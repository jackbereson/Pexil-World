import type { Advice } from "./advisor";
import type { Family, ManagedCity, ServiceKind } from "./management";
import { areaLots, type Area } from "./planning.ts";
import { streetscapeDemand } from "./surface-materials.ts";

export type QuickPlan = {
  family: Family;
  areaId?: string;
  priority?: number;
  service?: ServiceKind;
  utility?: "both" | "power" | "water";
  target?: number;
  levels?: number;
};

export type CityNeed = {
  label: string;
  detail: string;
  icon: string;
  plan: QuickPlan;
};

function staffed(city: ManagedCity, kind: ServiceKind) {
  return Object.values(city.services.facilities)
    .filter((facility) => facility.kind === kind)
    .reduce((sum, facility) => sum + facility.staffed_capacity, 0);
}

export function recommendedService(city: ManagedCity): QuickPlan {
  const patients = city.services.patients - staffed(city, "clinic");
  const students = city.services.students - staffed(city, "school");
  return patients > 0
    ? { family: "service", service: "clinic", target: Math.max(24, patients) }
    : { family: "service", service: "school", target: Math.max(24, students) };
}

export function recommendedUtility(city: ManagedCity): QuickPlan {
  const power = Math.max(
    0,
    city.utilities.power.demand - city.utilities.power.delivered,
  );
  const water = Math.max(
    0,
    city.utilities.water.demand - city.utilities.water.delivered,
  );
  return {
    family: "utility",
    utility:
      power && water ? "both" : power ? "power" : water ? "water" : "both",
    target: Math.max(100, Math.ceil(Math.max(power, water))),
  };
}

export function recommendedWaste(city: ManagedCity): QuickPlan | undefined {
  const day = city.strategy.history.at(-1);
  // Size treatment for households that can move into commissioned housing,
  // rather than waiting for a full district to overwhelm collection.
  const demand = Math.max(day?.residents ?? 0, (day?.housing ?? 0) * 2) +
    Object.values(city.logistics.businesses).reduce((sum, business) => sum + Math.floor(business.workers / 4), 0);
  const required = Math.ceil(demand * 1.15);
  const capacity = Object.values(city.utilities.waste.facilities).reduce((sum, facility) => {
    const service = city.utilities.coverage[facility.site];
    return sum + (service && service.power >= service.power_demand && service.water >= service.water_demand ? facility.capacity : 0);
  }, 0);
  const backlog = city.utilities.waste.stored.reduce((sum, amount) => sum + amount, 0);
  const history = city.territory_progress?.waste;
  const oldest = history?.[0], newest = history?.at(-1);
  const growingBacklog = history?.length === 7 && oldest && newest &&
    newest.backlog > oldest.backlog + Math.ceil((newest.generated - oldest.generated) / 6);
  if (capacity >= required && capacity > 0 && !growingBacklog) return;
  if (!demand && !backlog) return;
  return { family: "waste", target: Math.min(500, Math.max(48, required - capacity + Math.ceil(Math.min(120, backlog / 8)))) };
}

export function recommendedRepairDistrict(
  city: ManagedCity,
  areas: Area[],
  size: number,
): { area: Area; target: number } | undefined {
  let recommended: { area: Area; target: number } | undefined;
  let greatestDamage = 0;
  for (const area of areas) {
    let target = 0;
    let damage = 0;
    for (const id of areaLots(area, size)) {
      const site = city.sites[id];
      if (site.kind < 0 || site.condition >= 80) continue;
      target++;
      damage += 100 - site.condition;
    }
    if (damage > greatestDamage) {
      recommended = { area, target };
      greatestDamage = damage;
    }
  }
  return recommended;
}

export function planForAdvice(
  advice: Advice,
  city: ManagedCity,
): QuickPlan | undefined {
  if (advice.prerequisiteArea) {
    const priority = { areaId: advice.prerequisiteArea, priority: 5 };
    switch (advice.target) {
      case "utilityTool": return { ...recommendedUtility(city), ...priority };
      case "paletteRecovery": return { family: "recovery", ...priority };
      case "paletteRepair": return { family: "repair", ...priority };
      case "buildIndustry": return { family: "industry", target: 24, ...priority };
    }
  }
  switch (advice.target) {
    case "buildHomes":
      return { family: "residential" };
    case "buildJobs":
      return { family: "employment" };
    case "buildIndustry":
      return { family: "industry" };
    case "paletteClinic":
      return {
        family: "service",
        service: "clinic",
        target: Math.max(24, city.services.patients - staffed(city, "clinic")),
      };
    case "paletteSchool":
      return {
        family: "service",
        service: "school",
        target: Math.max(24, city.services.students - staffed(city, "school")),
      };
    case "paletteFire":
      return { family: "service", service: "fire", target: 12, priority: 5 };
    case "palettePolice":
      return { family: "service", service: "police", target: 12, priority: 5 };
    case "paletteWaste":
      return recommendedWaste(city);
    case "paletteRepair":
      return {
        family: "repair",
        target: city.sites.filter((site) => site.kind >= 0 && site.condition < 80).length,
        priority: 5,
      };
    case "paletteRecovery":
      return { family: "recovery", priority: 5 };
    case "paletteStreetscape":
      return { family: "streetscape", target: Math.min(36, streetscapeDemand(city)) };
    case "utilityDirective":
    case "utilityTool":
      return recommendedUtility(city);
  }
}

export function cityNeeds(city: ManagedCity): CityNeed[] {
  const needs: CityNeed[] = [];
  const power = city.utilities.power.demand - city.utilities.power.delivered;
  const water = city.utilities.water.demand - city.utilities.water.delivered;
  const patients = city.services.patients - staffed(city, "clinic");
  const students = city.services.students - staffed(city, "school");
  const daily = city.strategy.history.at(-1);
  if (patients > 0)
    needs.push({
      label: "Healthcare",
      detail: patients + " beyond staffed capacity",
      icon: "services",
      plan: {
        family: "service",
        service: "clinic",
        target: Math.max(24, patients),
      },
    });
  if (students > 0)
    needs.push({
      label: "Education",
      detail: students + " beyond staffed capacity",
      icon: "education",
      plan: {
        family: "service",
        service: "school",
        target: Math.max(24, students),
      },
    });
  if (power > 0)
    needs.push({
      label: "Power supply",
      detail: power.toLocaleString() + " kW shortfall",
      icon: "utilities",
      plan: {
        family: "utility",
        utility: "power",
        target: Math.max(100, power),
      },
    });
  if (water > 0)
    needs.push({
      label: "Water supply",
      detail: water.toLocaleString() + " m³/h shortfall",
      icon: "water",
      plan: {
        family: "utility",
        utility: "water",
        target: Math.max(100, water),
      },
    });
  if (daily && daily.housing > 0 && daily.occupied >= daily.housing)
    needs.push({
      label: "Housing demand",
      detail: "No vacant homes at last census",
      icon: "home",
      plan: { family: "residential" },
    });
  const upgrades = streetscapeDemand(city);
  if (upgrades) needs.push({ label: "Street finishes", detail: `${upgrades} surfaces eligible for improvement`, icon: "road", plan: { family: "streetscape", target: Math.min(upgrades,36) } });
  return needs.slice(0, 4);
}
