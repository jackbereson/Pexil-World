import type { ManagedCity, Policy, Proposal } from "./management";
import type { QuickPlan } from "./overview";
import type { Advice } from "./advisor.ts";
import { recommendedUtility, recommendedWaste } from "./overview.ts";
import { areaLots, rectangle, type Area } from "./planning.ts";
import { placementRules } from "./placement-preview.ts";
import { pitch } from "./world.ts";

export function constructionFunds(city: ManagedCity) {
  return Math.max(0, city.treasury - city.committed);
}

/** Approval still goes through Rust's revalidation and reservation transaction. */
export function canAutoApprove(city: ManagedCity, proposal: Proposal) {
  return proposal.revision === city.revision && proposal.projects.length > 0 &&
    !proposal.blockers.length && proposal.cost <= proposal.directive.budget &&
    proposal.cost <= constructionFunds(city);
}

export function hasPendingConstruction(city: ManagedCity) {
  return city.plans.some(plan => plan.projects.some(project =>
    project.status !== "complete" && project.status !== "cancelled"));
}
export function automaticTerritory(city:ManagedCity) {
  const quote=city.expansion;
  if(!quote || quote.blockers.length || !quote.land_pressure || quote.revision!==city.revision || hasPendingConstruction(city)) return;
  if(quote.available!==constructionFunds(city) || quote.fee+quote.reserve+quote.starter_budget>constructionFunds(city)) return;
  return quote;
}

/** Failed vacant-land assessments become relevant again when land, reservations,
 * access, utility capacity or flood conditions actually change. */
export function automaticPlacementState(city: ManagedCity) {
  const vacant = city.sites.flatMap((site, id) => site.kind < 0 && !site.locked ? [id] : []);
  const reserved = city.plans.flatMap(plan => plan.projects.filter(project =>
    project.site !== null && project.status !== "complete" && project.status !== "cancelled").map(project => project.site));
  const shortages = city.utilities.coverage.flatMap((service, id) =>
    service.power < service.power_demand || service.water < service.water_demand ?
      [`${id}:${service.power}/${service.power_demand}:${service.water}/${service.water_demand}`] : []);
  return [vacant.join(","), reserved.join(","), city.serviced.join(","), city.road_modes.join(","), city.urban?.revision,
    city.utilities.power.capacity, city.utilities.water.capacity, shortages.join(","),
    city.terrain?.flooded.join(","), city.terrain?.closed.join(",")].join("|");
}

/** Reconsider failed surveys after a month, or when a new territory is opened. */
export class AutomaticDistrictFailures {
  private entries = new Map<string, { area: Area; size: number; until: number }[]>();

  record(intent: string, area: Area, size: number, day: number) {
    const entries = this.entries.get(intent) ?? [];
    const active = entries.filter(entry => entry.size === size && entry.until > day &&
      entry.area.id !== area.id);
    active.push({ area, size, until: day + 30 });
    this.entries.set(intent, active);
  }

  areas(intent: string, size: number, day: number) {
    const active = (this.entries.get(intent) ?? []).filter(entry => entry.size === size && entry.until > day);
    if (active.length) this.entries.set(intent, active);
    else this.entries.delete(intent);
    return active.map(entry => entry.area);
  }

  clear() { this.entries.clear(); }
}

export function noAutomaticPlacement(proposal: Proposal) {
  return proposal.blockers.some(reason =>
    (proposal.capacity === 0 && /^Only 0 of .*capacity fits vacant/.test(reason)) ||
    reason === "Reinforcement would not restore the assessed utility shortage" ||
    reason === "The undersupplied parcel has no commissioned utility corridor");
}

/** Existing businesses need funded payroll before another commercial district. */
function canAddEmployment(city: ManagedCity, plan: QuickPlan) {
  return plan.family !== "employment" || (city.unfunded_private_jobs ?? 0) < Math.max(8, plan.target ?? 32);
}

/** Shared policy and development decision for the live advisor and long-play harness. */
export function automaticAction(city: ManagedCity, advice: Advice, preferred: QuickPlan | undefined,
  planAvailable: (plan: QuickPlan) => boolean, policyDue: boolean) {
  // A fully developed map still needs repairs, recovery and infrastructure
  // upgrades, but a vacant-parcel plan cannot proceed until land is freed.
  const hasVacantLand = city.sites.some(site => site.kind < 0 && !site.locked);
  const available = (plan: QuickPlan) => (hasVacantLand ||
    !["residential", "employment", "industry", "logistics", "service", "waste"].includes(plan.family)) &&
    canAddEmployment(city, plan) && planAvailable(plan);
  let plan = preferred && available(preferred) ? preferred : undefined;
  let guidance = advice;
  if (advice.target === "guideStarter" || !city.founded) return { advice: guidance, plan, policy: undefined };
  // A vacant construction parcel has zero live demand. A completed intervention
  // elsewhere must not prevent Auto from assessing that parcel's future load.
  const pending = city.plans.flatMap(plan => plan.projects).filter(project =>
    project.status !== "complete" && project.status !== "cancelled");
  const outage = pending.some(project => project.reason?.includes("Power or water"));
  const reinforcement = pending.some(project => ["utilities", "power", "water"].includes(project.work));
  if (outage && reinforcement) return { advice: guidance, plan: undefined, policy: undefined };
  if (outage) {
    const utility: QuickPlan = { family: "utility", utility: "both", target: 100, priority: 5 };
    if (available(utility)) return { advice: guidance, plan: utility, policy: undefined };
  }
  const development = automaticDevelopment(city, available);
  const day=city.strategy.history.at(-1);
  const preparingCapital=city.expansion?.target===128 && day && day.residents<city.expansion.required_residents && day.satisfaction>=city.expansion.required_satisfaction;
  const adequateServices=preparingCapital&&["school","clinic"].every(kind=>Object.values(city.services.facilities).some(facility=>facility.kind===kind&&facility.staffed_capacity>0));
  if ((!plan || (development?.priority === 5 && plan.priority !== 5) || plan.family === "streetscape" ||
      (plan.family === "residential" && development?.family === "employment") ||
      (development?.family === "waste" && plan.priority !== 5 && plan.family !== "waste") ||
      (development?.service && ["park", "clinic", "school", "police"].includes(development.service) && plan.priority !== 5 && plan.family !== "waste") ||
      (preparingCapital&&adequateServices&&plan.family==="service"&&plan.priority!==5&&(development?.family==="residential"||development?.family==="employment")) ||
      (development?.family === "industry" && plan.priority !== 5 && plan.family !== "waste")) && development && available(development)) {
    plan = development;
    guidance = { phase: "M6 · City development", title: "Continue city development", message: "Prepare the next funded project based on current city needs.", target: "pexiAction" };
  }
  if (plan?.family === "streetscape") plan = { ...plan, areaId: "free-placement" };
  if (plan && !plan.areaId && (city.size??0)>=96) {
    // Larger districts can commission several blocks in one assessment. Keep
    // using the normal placement and funding preflight for the full capacity.
    if (plan.family === "residential") plan={...plan,target:Math.max(plan.target??0,192),levels:4};
    if (plan.family === "employment") plan={...plan,target:Math.max(plan.target??0,128),levels:4};
  }
  const policy = advice.promote === undefined && plan?.priority !== 5 && policyDue ? automaticDevelopmentPolicy(city) : undefined;
  if (policy) {
    guidance = { phase: "M6 · Finance and policy", title: "Update development policies", message: "Adjust investment priorities and respond to the current budget forecast.", target: "pexiAction" };
    plan = undefined;
  }
  return { advice: guidance, plan, policy };
}

function satisfactionGoal(city: ManagedCity) {
  const expansion = city.expansion;
  const residents = city.strategy.history.at(-1)?.residents ?? 0;
  return expansion?.target === 128 && residents >= expansion.required_residents * 0.85
    ? expansion.required_satisfaction + 5 : expansion?.required_satisfaction ?? 70;
}

function parkDemand(city: ManagedCity, id: number, goal: number) {
  const field = city.services.fields[id];
  const residents = city.residents_by_site[id];
  // One point of satisfaction corresponds to three amenity points in the
  // simulation. Weight the remaining useful improvement by actual occupants.
  return residents * Math.max(0, Math.min(100 - field.amenity, (goal - field.satisfaction) * 3));
}

/** Fill actual unmet needs, and keep creating serviced capacity as the city fills. */
export function automaticDevelopment(city: ManagedCity, available = (_plan: QuickPlan) => true): QuickPlan | undefined {
  if (hasPendingConstruction(city)) return;
  if (city.terrain?.flooded.length || city.terrain?.closed.length)
    return { family: "recovery", priority: 5 };
  if (city.utilities.power.demand > city.utilities.power.delivered ||
      city.utilities.water.demand > city.utilities.water.delivered)
    return { ...recommendedUtility(city), priority: 5 };
  if (city.sites.some(site => site.kind >= 0 && site.condition < 80))
    return { family: "repair", priority: 5 };
  const day = city.strategy.history.at(-1);
  if (!day || !day.residents) return;
  const waste = recommendedWaste(city);
  if (day.residents >= 48 && waste && available(waste)) return { ...waste, priority: 4 };
  const businesses = Object.values(city.logistics.businesses);
  const marketStock = businesses.reduce((sum, business) => sum + business.goods, city.logistics.external_goods);
  const workshops = businesses.filter(business => business.kind === "workshop");
  // One ordinary workshop has 24 jobs and at most 20 goods per worker-day.
  // Expand processing only if there is both real material stock and unmet retail demand.
  const recyclable = city.economy.materials + workshops.reduce((sum, business) => sum + business.material, 0);
  const processingCapacity = workshops.length * 24 * 20;
  const needIndustry = city.logistics.raw > 0 && !workshops.length ||
    city.logistics.raw === 0 && recyclable > day.residents * 7 && processingCapacity < day.residents;
  if (needIndustry && marketStock < day.residents * 2 && available({ family: "industry" }) &&
      businesses.some(business => business.kind === "market"))
    return { family: "industry", target: 24, priority: 4 };
  const expansion=city.expansion;
  const goal = satisfactionGoal(city);
  if((!expansion || day.residents>=expansion.required_residents*(expansion.target===128?0.6:0.9)) && day.satisfaction<goal){
    const localClinicNeed = city.services.fields.reduce((total, field, id) => total +
      (!field.clinic_access ? city.residents_by_site[id] * Math.max(0, 85-field.health) / 85 : 0), 0);
    const localSchoolNeed = city.services.fields.reduce((total, field) => total +
      (!field.school_access ? field.students : 0), 0);
    if (localClinicNeed >= 24 && city.services.patients > city.services.clinic_bookings) {
      const clinic: QuickPlan = { family: "service", service: "clinic", target: Math.min(100, Math.ceil(localClinicNeed)), priority: 4 };
      if (available(clinic)) return clinic;
    }
    if (localSchoolNeed >= 24 && city.services.students > city.services.school_bookings) {
      const school: QuickPlan = { family: "service", service: "school", target: Math.min(100, localSchoolNeed), priority: 4 };
      if (available(school)) return school;
    }
    // Capital can continue growing when homes are nearly full and there are
    // funded vacancies. Optional amenity surveys must not indefinitely displace
    // housing after the city has secured the final territory.
    if (!expansion && city.size === 128 && day.housing > 0 && day.satisfaction >= 65 &&
        day.occupied >= day.housing * 0.95 && (city.job_capacity ?? 0) >= day.employed + 48 &&
        available({ family: "residential" })) {
      return { family: "residential", target: 48, priority: 4 };
    }
    const park: QuickPlan = { family: "service", service: "park", target: 100, priority: 4 };
    const amenityPotential = city.sites.reduce((total, _, id) => total + parkDemand(city, id, goal), 0) /
      Math.max(1, day.residents * 3);
    if (amenityPotential >= 1 && available(park)) return park;
    // If neighborhood amenity is largely saturated, further parks have little
    // measurable benefit. Provide real safety coverage where residents lack it,
    // while retaining the long-run operating budget for the additional staff.
    const safetyPotential = city.services.fields.reduce((total, field, id) => total +
      city.residents_by_site[id] * Math.max(0, Math.min(40-field.safety, (goal-field.satisfaction)*5)), 0) /
      Math.max(1, day.residents * 5);
    const police: QuickPlan = { family: "service", service: "police", target: 24, priority: 4 };
    const recent = city.strategy.history.slice(-365);
    const deficit = Math.max(0, recent.reduce((total, sample) => total + sample.expenses - sample.income, 0));
    const payroll = 12 * 120 * 365;
    if (safetyPotential >= 1 && (recent.length < 365 || (deficit + payroll) * 100 < constructionFunds(city)) &&
        available(police)) return police;
  }
  const minimumHousing = { settlement: 32, town: 100, city: 375, metropolis: 1250, megacity:3000, capital:0 }[city.strategy.stage];
  if ((day.employed < day.residents * 0.45 ||
      (day.occupied < day.housing * 0.85 && (city.job_capacity ?? Infinity) <= day.employed + 4)) &&
      canAddEmployment(city, { family: "employment", target: 32 }) && available({ family: "employment" }))
    return { family: "employment", target: 32, priority: 4 };
  if ((day.housing < minimumHousing || day.occupied >= day.housing * 0.85) && available({ family: "residential" }))
    return { family: "residential", target: 48, priority: 4 };
  if (day.satisfaction < 55 && !Object.values(city.services.facilities).some(facility => facility.kind === "park"))
    return { family: "service", service: "park", target: 60 };
}

/** Reuse the normal placement eligibility check and survey an adjacent-sized block when needed. */
export function automaticDistrict(city: ManagedCity, plan: QuickPlan, target: number,
  areas: Area[], size: number, streets: Int32Array, entireCity: Area, failedAreas: Area[] = []) {
  if (plan.family === "utility") {
    // Repair actual delivery bottlenecks near the affected buildings. Adding
    // another source to a previously selected district cannot fix a remote
    // unsupplied branch even when total network generation is ample.
    const deficit = (id: number) => {
      const coverage = city.utilities.coverage[id];
      if (!coverage) return 0;
      const power = plan.utility === "water" ? 0 : Math.max(0, coverage.power_demand - coverage.power);
      const water = plan.utility === "power" ? 0 : Math.max(0, coverage.water_demand - coverage.water);
      return power + water;
    };
    const blocked = city.plans.flatMap(plan => plan.projects).find(project =>
      project.site !== null && project.status !== "complete" && project.status !== "cancelled" &&
      project.reason?.includes("Power or water"));
    let site = blocked?.site ?? -1, largest = 0;
    for (let id = 0; id < city.sites.length; id++) {
      if (blocked) break;
      const shortage = deficit(id);
      if (shortage > largest) { site = id; largest = shortage; }
    }
    if (site < 0) return;
    const x = site % size, z = Math.floor(site / size);
    const left = Math.max(0, x - 2), top = Math.max(0, z - 2);
    const right = Math.min(size, x + 3), bottom = Math.min(size, z + 3);
    let shortage = 0;
    for (let row = top; row < bottom; row++)
      for (let col = left; col < right; col++) shortage += deficit(row * size + col);
    const edge = (1 - size / 2) * pitch;
    return { area: { id: `auto-utility-${size}-${site}`, name: "Undersupplied utility district",
      polygon: rectangle(edge + left * pitch, edge + top * pitch, edge + right * pitch, edge + bottom * pitch) },
      target: Math.max(100, Math.ceil(shortage * 1.15)) };
  }
  const rules = placementRules(city, entireCity, size, streets, plan.family, target, 0);
  const failedIds = new Set(failedAreas.map(area => area.id));
  const failedLots = new Set(failedAreas.flatMap(area => areaLots(area, size)));
  const eligible = city.sites.map((_, id) => !rules.plotReason(id));
  const perPlot = plan.family === "residential" ? 6*(plan.levels??2) : plan.family === "employment" ? 8*(plan.levels??2) :
    plan.family === "industry" || plan.family === "logistics" ? 24 : 0;
  const required = perPlot ? Math.ceil(target / perPlot) : 1;
  const edge = (1 - size / 2) * pitch;
  if (plan.family === "waste" && size >= 96) {
    // Collection is routed over the street network. When the first neighborhood
    // survey cannot find access, include a larger connected catchment before
    // moving farther from the actual refuse demand.
    const prefix = `auto-waste-${size}-`;
    for (const failed of failedAreas) {
      if (!failed.id.startsWith(prefix)) continue;
      const center = Number(failed.id.slice(prefix.length));
      const id = `auto-waste-wide-${size}-${center}`;
      if (failedIds.has(id)) continue;
      const x = center % size, z = Math.floor(center / size);
      const left = Math.max(0, x - 8), top = Math.max(0, z - 8);
      const right = Math.min(size, x + 9), bottom = Math.min(size, z + 9);
      return { area: { id, name: "Connected waste collection catchment",
        polygon: rectangle(edge + left * pitch, edge + top * pitch, edge + right * pitch, edge + bottom * pitch) }, target };
    }
  }
  if (plan.family === "waste" || plan.family === "service" &&
      (plan.service === "park" || plan.service === "school" || plan.service === "clinic" ||
        plan.service === "police" && plan.priority !== 5)) {
    const waste = plan.family === "waste";
    const service = waste ? "waste" : plan.service!;
    const goal = satisfactionGoal(city);
    // Expand facilities near observed demand. Existing amenities or school
    // and clinic access reduce the benefit of another site in that neighborhood.
    const pressure = city.sites.map((_, id) => {
      const field = city.services.fields[id];
      switch (service) {
        case "waste": return city.utilities.waste.stored[id];
        case "school": return field.students * (field.school_access ? 1 : 2);
        case "clinic": return city.residents_by_site[id] * Math.max(0, 85 - field.health) * (field.clinic_access ? 1 : 3);
        case "police": return city.residents_by_site[id] * Math.max(0, Math.min(40-field.safety, (goal-field.satisfaction)*5));
        default: return parkDemand(city, id, goal);
      }
    });
    // Explicit park advice can be relevant even when the current rank's
    // satisfaction floor is already met. Survey real remaining amenity benefit.
    if (service === "park" && !pressure.some(value => value > 0)) {
      for (let id = 0; id < pressure.length; id++)
        pressure[id] = city.residents_by_site[id] * Math.max(0, 100-city.services.fields[id].amenity);
    }
    let best = -1, bestScore = 0;
    // Optional amenities serve existing neighborhoods. On mature maps the
    // engine reports actual two-way access to each parcel entrance, so Auto
    // can avoid repeatedly surveying disconnected vacant terrain.
    const connected = service === "park" || service === "police" ? city.road_access : undefined;
    for (let id=0; id<eligible.length; id++) {
      if (!eligible[id] || failedLots.has(id) || connected && !connected[id]) continue;
      const x=id%size, z=Math.floor(id/size);
      let score=0;
      for (let row=Math.max(0,z-6);row<=Math.min(size-1,z+6);row++) {
        for (let col=Math.max(0,x-6);col<=Math.min(size-1,x+6);col++) {
          const distance=Math.abs(row-z)+Math.abs(col-x);
          if(distance>6)continue;
          score+=pressure[row*size+col]/(distance+1);
        }
      }
      if(score>bestScore){best=id;bestScore=score;}
    }
    if(best>=0){
      const x=best%size,z=Math.floor(best/size);
      // Include the surrounding street junctions and space for utility work.
      // A single-lot area cannot normally contain a street segment midpoint.
      const left=Math.max(0,x-2),top=Math.max(0,z-2),right=Math.min(size,x+3),bottom=Math.min(size,z+3);
      return {area:{id:`auto-${service}-${size}-${best}`,name:waste ? "Neighborhood waste collection" : `Neighborhood ${service}`,polygon:rectangle(edge+left*pitch,edge+top*pitch,edge+right*pitch,edge+bottom*pitch)},target};
    }
    if (service === "park" || service === "police") return;
  }
  // Funding assessment may consume another eligible parcel for utilities.
  // Prefer a district with room for that infrastructure before using up its
  // final vacant plot. The fallback still considers isolated vacant land.
  const existing = areas.filter(area => !failedIds.has(area.id)).map(area => ({ area, count: areaLots(area, size).filter(id => eligible[id]).length }))
    .filter(candidate => candidate.count >= required + 1)
    .sort((a, b) => b.count - a.count)[0]?.area;
  if (existing && plan.family !== "employment") return { area: existing, target };

  const block = 8;
  let best = 0;
  let area: Area | undefined;
  let local: { area: Area; count: number; demand: number } | undefined;
  const workers = city.strategy.history.at(-1);
  const workerShare = Math.max(0.45, (workers?.employed ?? 0) / Math.max(1, workers?.residents ?? 0));
  for (let row = 0; row < size; row += block) {
    for (let col = 0; col < size; col += block) {
      if (failedIds.has(`auto-district-${size}-${col}-${row}`)) continue;
      const right = Math.min(size, col + block), bottom = Math.min(size, row + block);
      let count = 0;
      for (let z = row; z < bottom; z++)
        for (let x = col; x < right; x++) if (eligible[z * size + x]) count++;
      if (!count) continue;
      const district = {
        id: `auto-district-${size}-${col}-${row}`,
        name: `Expansion ${col / block + 1}-${row / block + 1}`,
        polygon: rectangle(edge + col * pitch, edge + row * pitch, edge + right * pitch, edge + bottom * pitch),
      };
      if (count > best) { best = count; area = district; }
      if (plan.family === "employment") {
        let residents = 0, jobs = 0;
        for (let z = Math.max(0, row - 4); z < Math.min(size, bottom + 4); z++) {
          for (let x = Math.max(0, col - 4); x < Math.min(size, right + 4); x++) {
            const id = z * size + x;
            const distance = Math.max(0, col - x, x - right + 1) + Math.max(0, row - z, z - bottom + 1);
            const weight = 1 / (1 + distance);
            residents += city.residents_by_site[id] * weight;
            jobs += city.operating_jobs_by_site[id] * weight;
          }
        }
        const demand = residents * workerShare - jobs;
        // Keep a parcel for connection work when possible, and size the batch
        // to a district's measured local job shortage.
        if (count >= 2 && demand > (local?.demand ?? 0))
          local = { area: district, count, demand };
      }
    }
  }
  if (local) return { area: local.area, target: Math.min(target, (local.count - 1) * perPlot, Math.max(perPlot, Math.ceil(local.demand))) };
  if (existing) return { area: existing, target };
  if (area) return { area, target: perPlot ? Math.min(target, best * perPlot) : target };
}

/** Select development priorities from actual demand and respond gradually to a deficit. */
export function automaticDevelopmentPolicy(city: ManagedCity): Policy | undefined {
  const day = city.strategy.history.at(-1);
  if (!day || !day.residents) return;
  const current = city.strategy.policy;
  const utilities = city.utilities.power.demand > city.utilities.power.delivered ||
    city.utilities.water.demand > city.utilities.water.delivered ||
    city.utilities.waste.stored.some(value => value >= 80) ||
    !!city.terrain?.flooded.length;
  const emergency = city.services.incidents.some(incident => incident.status === "waiting");
  const priorities: Policy["priorities"] = [
    day.occupied >= day.housing * 0.85 ? 5 : 3,
    day.employed < day.residents * 0.45 ? 5 : 3,
    utilities || city.sites.some(site => site.kind >= 0 && site.condition < 80) ? 5 : 3,
    emergency || city.services.patients > 0 || day.satisfaction < 55 ? 5 : 3,
  ];
  const recentDays = city.strategy.history.slice(-365);
  const annualDeficit = recentDays.length >= 365
    ? recentDays.reduce((sum, sample) => sum + sample.expenses - sample.income, 0) : 0;
  const taxReviewDue = day.tick % (3600 * 30) === 0;
  let tax_rate = city.strategy.history.length >= 3 && (city.strategy.forecast_30_days < 0 ||
    annualDeficit * 100 > constructionFunds(city))
    ? Math.max(current.tax_rate, Math.min(30, current.tax_rate + 2))
    : current.tax_rate;
  // An emerging sustained deficit can be hidden by an older annual surplus.
  // Review a complete quarter at the monthly boundary before changing the
  // rate by one point, using the same long-run reserve as the annual check.
  if (tax_rate === current.tax_rate && taxReviewDue && recentDays.length >= 90) {
    const quarter = recentDays.slice(-90);
    const quarterDeficit = quarter.reduce((sum, sample) => sum + sample.expenses - sample.income, 0);
    if (quarterDeficit * 365 / 90 * 100 > constructionFunds(city))
      tax_rate = Math.min(30, current.tax_rate + 1);
  }
  // Revisit the maximum tax rate once a year of actual operations is funded.
  // Review at most monthly so the next decision can observe a full month of
  // receipts at the new rate. Estimate conservatively as if all income were
  // wage tax and retain a year's expenses plus the existing 100-year runway.
  if (tax_rate === current.tax_rate && current.tax_rate > 10 && recentDays.length === 365 &&
      annualDeficit <= 0 && taxReviewDue && day.service_percent >= 97 &&
      day.satisfaction >= 65 && day.debt === 0 && !emergency) {
    const month = recentDays.slice(-30);
    const income = month.reduce((sum, sample) => sum + sample.income, 0);
    const expenses = month.reduce((sum, sample) => sum + sample.expenses, 0);
    const estimatedTaxLoss = Math.ceil(income / current.tax_rate);
    const projectedDeficit = Math.max(0, expenses + estimatedTaxLoss - income) * 365 / 30;
    const reserve = Math.max(expenses * 365 / 30, recentDays.reduce((sum, sample) => sum + sample.expenses, 0));
    if (projectedDeficit * 100 + reserve <= constructionFunds(city)) tax_rate--;
  }
  if (tax_rate === current.tax_rate && priorities.every((value, index) => value === current.priorities[index])) return;
  return { ...current, tax_rate, priorities };
}

/** Reallocate a restricted investment category only when the city can fund the actual plan. */
export function automaticFundingPolicy(city: ManagedCity, proposal: Proposal): Policy | undefined {
  const current = city.strategy.policy;
  const available = constructionFunds(city);
  if (!current.allocation_enabled || available <= 0 || proposal.cost > available ||
      !proposal.blockers.some(reason => reason.includes("allocation")) ||
      !proposal.blockers.every(reason => reason.includes("allocation") || reason.includes("budget ceiling"))) return;
  const family = proposal.directive.family;
  const category = family === "residential" ? 0 : ["employment", "industry", "logistics"].includes(family) ? 1 :
    ["service", "research", "spaceport", "launch", "life_support"].includes(family) ? 3 : 2;
  const allocations = [...current.allocations] as Policy["allocations"];
  const required = Math.ceil(proposal.cost / available * 100);
  const previous = allocations[category];
  // A changed allocation establishes a new envelope through the normal policy command.
  const share = previous === 100 && required < 100 ? 99 : Math.max(required, Math.min(100, previous + 1));
  if (share === previous) return;
  let increase = share - previous;
  allocations[category] = share;
  const others = [0, 1, 2, 3].filter(index => index !== category)
    .sort((a, b) => allocations[b] - allocations[a]);
  if (increase < 0) allocations[others[0]] -= increase;
  else for (const index of others) {
    const transfer = Math.min(allocations[index], increase);
    allocations[index] -= transfer;
    increase -= transfer;
  }
  return { ...current, allocations };
}
