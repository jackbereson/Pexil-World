import type { Campaign, MapScale } from "./campaign.ts";
import type { ManagedCity, Project, Proposal } from "./management.ts";
import { urbanAdvice, type UrbanAdvisorContext } from "./advisor-urban.ts";
import { streetscapeDemand } from "./surface-materials.ts";

export type Advice = {
  phase: string;
  title: string;
  message: string;
  target?: string;
  category?: string;
  prerequisiteArea?: string;
  promote?: number;
};

export type AdvisorContext = {
  city: ManagedCity;
  residents: number;
  paused: boolean;
  speed: number;
  proposal?: Proposal;
  hasArea: boolean;
  logisticsOpen: boolean;
  portfolioOpen: boolean;
  financeOpen: boolean;
  utilityOpen: boolean;
  followingShipment: number | null;
  editing: boolean;
  placement?: "building" | "zone" | "roads" | "district" | "draft";
  directiveReady?: boolean;
  draftReady?: boolean;
  areaDraftReady?: boolean;
  goalViewOpen?: boolean;
  launchTarget?: string;
  launchCargo?: string;
  launchEnabled?: boolean;
  campaign?: Campaign;
  scale: MapScale;
  location: string;
  urban?: UrbanAdvisorContext;
};
const advice = (
  phase: string,
  title: string,
  message: string,
  target?: string,
  category?: string,
): Advice => ({ phase, title, message, target, category });
const manage = "manageToolGroup";
const utilities = "utilityToolGroup";
const zoning = "buildToolGroup";
const transport = "networkToolGroup";
const safety = "safetyToolGroup";
const services = "serviceToolGroup";

function constructionPrerequisite(ctx: AdvisorContext, pending: Project[]): Advice | undefined {
  const { city, paused, speed } = ctx;
  const flood = pending.find(p => p.reason?.includes("Flood"));
  const outage = pending.find(p => p.reason?.includes("Power or water"));
  const delivery = pending.find(p => p.reason?.includes("material delivery"));
  const launch = pending.find(p => p.reason?.includes("launch pad"));
  const pad = launch?.site != null ? city.sites[launch.site] : undefined;
  const coverage = launch?.site != null ? city.utilities.coverage[launch.site] : undefined;
  const padOutage = coverage && (coverage.power < coverage.power_demand || coverage.water < coverage.water_demand);
  const repair = pad && pad.condition < 50;
  const blocked = flood ?? outage ?? (padOutage || repair ? launch : undefined) ?? delivery;
  if (!blocked) return;
  const owner = city.plans.find(plan => plan.projects.includes(blocked));
  const area = owner?.directive?.area;
  if (!area) return;
  const family = flood ? "recovery" : outage || padOutage ? "utility" : repair ? "repair" : "industry";
  if (family === "industry") {
    // Rust includes stock already on the road in the shortfall report.
    if (!city.construction_shortfall || !ctx.residents || !city.logistics.raw ||
        Object.values(city.logistics.businesses).some(b => b.kind === "workshop")) return;
  }
  const matches = (p: Project) => family === "utility"
    ? p.work === "utilities" || p.work === "power" || p.work === "water"
    : family === "industry" ? p.work === "workshop"
    : family === "repair" ? p.work === "repair" && p.site === launch?.site
    : p.work === "recovery";
  const related = city.plans.filter(plan => family === "industry" || plan.directive.area.id === area.id);
  const existing = related.find(plan => plan.projects.some(p =>
    matches(p) && p.status !== "cancelled" && p.status !== "complete"));
  const label = family === "utility" ? "utility reinforcement" : family === "industry"
    ? "material production" : family === "repair" ? "launch pad repairs" : "flood recovery";
  const phase = "M2 · Construction";
  if (existing) {
    if (existing.directive.priority < 5)
      return { ...advice(phase, "Prioritize " + label,
        "Move the approved plan to highest priority so blocked work can resume.", "pexiAction"),
        promote: existing.id };
    const problem = existing.projects.find(p => matches(p) && p.reason && p.status !== "cancelled");
    if (problem?.reason && !problem.reason.includes("material delivery"))
      return advice(phase, "Prerequisite needs attention", problem.reason, "planPortfolio", manage);
    return advice(phase, paused ? "Resume priority construction" : "Completing " + label,
      "The prerequisite is first in the queue. Crews will retry the blocked work automatically.",
      paused ? "planPause" : speed < 4 ? "speed4" : undefined);
  }
  // A completed intervention that did not clear the same blocker needs inspection.
  // Project IDs increase on approval and survive a save/load cycle.
  if (related.some(plan => plan.directive.priority === 5 && plan.directive.family === family &&
      plan.projects.some(p => matches(p) && p.id > blocked.id && p.status === "complete")))
    return advice(phase, "Check the blocked site",
      "The priority work is complete. " + blocked.reason + ". Inspect the project before funding another plan.",
      paused ? "planPause" : "planPortfolio", manage);
  if (family === "industry" && !city.economy.materials)
    return advice(phase, "Materials exhausted", "Supply materials before starting a workshop.", "logisticsTool", manage);
  const target = family === "utility" ? "utilityTool" : family === "industry"
    ? "buildIndustry" : family === "repair" ? "paletteRepair" : "paletteRecovery";
  return { ...advice(phase, "Prioritize " + label,
    area.name + " needs " + label + ". Build it first, then retry the blocked project.", target),
    prerequisiteArea: area.id };
}

function construction(
  ctx: AdvisorContext,
  pending: Project[],
  complete: number,
  total: number,
): Advice {
  const { city, paused, speed } = ctx;
  const prerequisite = constructionPrerequisite(ctx, pending);
  if (prerequisite) return prerequisite;
  const progress = complete + "/" + total + " projects complete. ";
  if (pending.some((p) => p.reason?.includes("Flood")))
    return advice(
      "M7 · Terrain",
      "Flood recovery required",
      "Flooding has interrupted construction. Select the affected district and plan recovery works.",
      "paletteRecovery",
      safety,
    );
  if (pending.some((p) => p.reason?.includes("Power or water")))
    return advice(
      "M4 · Utilities",
      "Restore utilities",
      "A project cannot proceed without connected power and water. Check the network and reinforce the affected connection.",
      ctx.utilityOpen ? "utilityDirective" : "utilityTool",
      utilities,
    );
  if (pending.some((p) => p.reason?.includes("cash")))
    return advice(
      "M6 · Finance",
      "Construction funds unavailable",
      "A project is waiting for committed cash. Review your budget and construction priorities.",
      ctx.financeOpen ? "budgetTab" : "financeTool",
      manage,
    );
  if (pending.some((p) => p.reason?.includes("Road directions")))
    return advice(
      "M2 · Construction",
      "Road layout conflict",
      "A road project conflicts with the live network. Inspect road directions and access.",
      "paletteStreets",
      transport,
    );
  if (pending.some((p) => p.reason?.includes("launch pad")))
    return advice(
      "M8 · Space program",
      "Launch pad needs support",
      "Check staffing, utility supply, road access and condition before the mission can proceed.",
      "regionTool",
    );
  const material = pending.find((p) => p.reason?.includes("material delivery"));
  if (material) {
    const shipments = city.logistics.shipments.filter(
      (s) =>
        s.project === material.id &&
        s.commodity === "material" &&
        !["delivered", "cancelled"].includes(s.state),
    );
    if (shipments.some((s) => s.state === "blocked"))
      return advice(
        "M3 · Freight",
        "Delivery route blocked",
        material.reason +
          ". A material shipment is blocked. Check road connections between the supplier and the site.",
        "paletteStreets",
        transport,
      );
    if (paused)
      return advice(
        "M3 · Freight",
        "Resume material deliveries",
        progress +
          material.reason +
          ". Press Play to let freight and crews continue.",
        "planPause",
      );
    if (!ctx.logisticsOpen)
      return advice(
        "M3 · Freight",
        "Check material deliveries",
        progress +
          material.reason +
          ". Open Goods and deliveries to inspect the freight queue.",
        "logisticsTool",
        manage,
      );
    // The freight panel displays the last 20 active orders.
    const shown = city.logistics.shipments
      .filter((s) => !["delivered", "cancelled"].includes(s.state))
      .slice(-20);
    const visibleShipments = shipments.filter((s) => shown.includes(s));
    const incoming =
      visibleShipments.find((s) => s.state === "in_transit") ??
      visibleShipments[0];
    if (incoming && ctx.followingShipment !== incoming.id)
      return advice(
        "M3 · Freight",
        "Track the delivery",
        material.reason +
          ". " +
          incoming.quantity +
          " units are " +
          (incoming.state === "in_transit"
            ? "on their way"
            : "reserved for this project") +
          ". Follow the cargo to see its progress.",
        "advisor-shipment-" + incoming.id,
      );
    return advice(
      "M3 · Freight",
      incoming ? "Allow freight to arrive" : "Waiting for a material order",
      material.reason +
        ". Keep the simulation running while freight is dispatched and delivered.",
      speed < 4 ? "speed4" : undefined,
    );
  }
  const unknown = pending.find((p) => p.reason);
  if (unknown)
    return advice(
      "M2 · Construction",
      "Project requires attention",
      unknown.reason + ". Inspect the approved plan for details.",
      ctx.portfolioOpen ? undefined : "planPortfolio",
      manage,
    );
  if (paused)
    return advice(
      "M2 · Construction",
      "Resume construction",
      progress + "Press Play to let crews work.",
      "planPause",
    );
  return advice(
    "M2 · Construction",
    "Construction is underway",
    progress +
      pending.filter((p) => p.status === "building").length +
      " projects are building. Allow crews to complete the remaining work.",
    speed < 4 ? "speed4" : undefined,
  );
}

function regionAdvice(ctx: AdvisorContext): Advice {
  const campaign = ctx.campaign;
  if (!campaign)
    return advice(
      "M8 · Region",
      "Loading the regional map",
      "Regional settlement information is being synchronized.",
    );
  const location = campaign.locations.find((l) => l.id === ctx.location);
  const world = location && campaign.world_locations[location.id];
  const city = campaign.cities.find((c) => c.id === location?.city);
  if (world && !city) {
    const stock = campaign.orbital_stock[world] ?? 0,
      kits = campaign.orbital_support[world] ?? 0;
    if (
      ["tide_garden", "stone_ring"].includes(world) &&
      !campaign.licenses.includes(world)
    )
      return advice(
        "M8 · Expansion",
        "Negotiate a settlement license",
        "Review the native polity agreement required to establish a settlement here.",
        "regionLicense",
      );
    if (stock < 100 || kits < 40) {
      const cargo = stock < 100 ? "material" : "life_support";
      const inbound = campaign.missions?.some(
        (m) =>
          m.target === world &&
          ["assembly", "flight"].includes(m.status) &&
          campaign.payloads?.[String(m.id)] === cargo,
      );
      if (inbound)
        return advice(
          "M8 · Expansion",
          "Landing supplies on the way",
          "A matching cargo mission is underway. Allow assembly and flight to finish before authorizing another delivery.",
          ctx.paused ? "planPause" : ctx.speed < 4 ? "speed4" : undefined,
        );
      const target =
        ctx.launchTarget !== world
          ? "launchTarget"
          : ctx.launchCargo !== cargo
            ? "launchCargo"
            : ctx.launchEnabled
              ? "launchMission"
              : "regionReturn";
      return advice(
        "M8 · Expansion",
        "Deliver landing supplies",
        stock +
          "/100 material and " +
          kits +
          "/40 life-support kits delivered. " +
          (target === "regionReturn"
            ? "Develop research, staffed launch capacity and material production to unlock cargo missions."
            : "Prepare cargo missions to complete the landing reserves."),
        target,
      );
    }
  }
  if (!city)
    return advice(
      "M8 · Expansion",
      "Establish a new settlement",
      "Review the location and founding allocation, then establish the settlement.",
      "regionFound",
    );
  const colony = campaign.colonies[city.id];
  if (colony && !colony.operating)
    return advice(
      "M8 · Colony",
      "Life-support outage",
      colony.supply +
        " life-support units remain. Arrange resupply and staffed recycling.",
      city.id === campaign.active ? "planLifeSupport" : "regionEnter",
    );
  if (city.id !== campaign.active) {
    const route = campaign.routes.find(
      (r) =>
        (r.from === city.id && r.to === campaign.active) ||
        (r.to === city.id && r.from === campaign.active),
    );
    if (!route && !world && !campaign.colonies[campaign.active])
      return advice(
        "M8 · Region",
        "Connect the settlements",
        "Commission a regional corridor so settlements can exchange supplies.",
        "regionConnect",
      );
    if (route?.complete)
      return advice(
        "M8 · Trade",
        "Regional trade is available",
        "Choose cargo, quantity and direction to exchange supplies along this corridor.",
        "regionShip",
      );
    if (route)
      return advice(
        "M8 · Region",
        "Corridor under construction",
        "The regional link needs time and commissioned local access.",
        ctx.paused ? "planPause" : "regionEnter",
      );
    return advice(
      "M8 · Region",
      "Inspect the settlement",
      "Open this settlement to manage its local supply and construction.",
      "regionEnter",
    );
  }
  if (ctx.city.strategy.stage === "settlement")
    return advice(
      "M8 · Region",
      "Survey the region",
      "Select another location, or reach town status to unlock research and launch facilities.",
      "regionLocation",
    );
  const program = campaign.programs[city.id];
  const works = ctx.city.plans
    .flatMap((p) => p.projects)
    .filter((p) => p.status !== "cancelled");
  if (!works.some((p) => p.work === "research"))
    return advice(
      "M8 · Space program",
      "Build a research lab",
      "Qualified residents in a staffed and supplied lab generate research points.",
      "planResearch",
    );
  if (!works.some((p) => p.work === "spaceport"))
    return advice(
      "M8 · Space program",
      "Build a launch pad",
      "A staffed launch pad is needed to assemble orbital missions.",
      "planSpaceport",
    );
  if (
    Math.floor((program?.research_ticks ?? 0) / 1800) >= 8 &&
    (program?.pad_staff ?? 0) >= 2 &&
    city.production > 0
  )
    return advice(
      "M8 · Space program",
      "Prepare a space mission",
      "The basic launch requirements are met. Choose a destination and cargo payload.",
      "launchTarget",
    );
  return advice(
    "M8 · Space program",
    "Develop orbital readiness",
    "Research, operational pad staffing and material production are required. Continue local development.",
    "regionReturn",
  );
}

export function missingEmergencyService(city: ManagedCity, kind: "fire" | "police") {
  return !Object.values(city.services.facilities).some(f => f.kind === kind) &&
    !city.plans.some(plan => plan.projects.some(p =>
      p.work === kind && p.status !== "cancelled" && p.status !== "complete"));
}

export function cityAdvice(ctx: AdvisorContext): Advice {
  const { city, residents, proposal, paused } = ctx;
  if (ctx.scale !== "city") return regionAdvice(ctx);
  if (ctx.urban?.phase === "review") {
    const guidance = urbanAdvice(city, ctx.urban);
    if (guidance) return guidance;
  }
  if (proposal)
    return proposal.blockers.length
      ? advice(
          "M1 · Planning",
          "Revise the plan",
          proposal.blockers[0],
          "reviseProposal",
        )
      : advice(
          "M1 · Planning",
          "Review the development plan",
          proposal.projects.length +
            " projects cost " +
            proposal.cost.toLocaleString() +
            ". Review the details, then approve construction.",
          "approveProposal",
        );
  if (ctx.areaDraftReady)
    return advice(
      "M1 · Survey",
      "Save the district",
      "Name the selected planning area and save it to use for your development.",
      "confirmArea",
    );
  if (!city.founded && ctx.editing)
    return advice(
      "M1 · Survey",
      "Draw your first district",
      "Draw a boundary around the land you want to develop, then save the planning area.",
    );
  if (!city.founded)
    return ctx.hasArea
      ? advice(
          "M1 · Founding",
          "Let's establish your city",
          "Name your settlement and choose its starting budget. Select Establish settlement when ready.",
          "foundSettlement",
          "mapToolGroup",
        )
      : advice(
          "M1 · Survey",
          "Select your first district",
          "Choose a survey area or draw a district on the map.",
          "areaPicker",
          "mapToolGroup",
        );
  if (ctx.editing) {
    if (ctx.draftReady && ctx.directiveReady)
      return advice(
        "M1 · Planning",
        "Review the drawn plan",
        "The selected street or plot draft is ready to assess. Review costs and construction before approval.",
        "assessDirective",
      );
    const instruction =
      ctx.placement === "building"
        ? "Click an eligible plot on the map. The placement preview shows access and utility requirements."
        : ctx.placement === "zone"
          ? "Drag over vacant plots to paint the zone. Connect roads and utilities to make the buildings operational."
          : ctx.placement === "roads"
            ? "Draw a street alignment on the map, then review the cost and construction."
            : ctx.placement === "district"
              ? "Draw the district boundary on the map, then save the planning area."
              : "Complete the current draft on the map. I will check the city again when you finish.";
    return advice("M1 · Planning", "Place your development", instruction);
  }
  if (ctx.urban) {
    const guidance = urbanAdvice(city, ctx.urban);
    if (guidance) return guidance;
  }
  const projects = city.plans
    .flatMap((p) => p.projects)
    .filter((p) => p.status !== "cancelled");
  const pending = projects.filter((p) => p.status !== "complete");
  const plannedHomes = projects.some((p) => p.work === "housing");
  const incident = city.services.incidents.find(i => i.status === "waiting") ??
    city.services.incidents.find(i => i.status === "responding");
  if (!ctx.directiveReady && incident) {
    const kind = incident.kind === "fire" ? "fire" : "police";
    if (incident.status === "waiting" && missingEmergencyService(city, kind))
      return advice(
        "M5 · Safety", kind === "fire" ? "Build a fire station" : "Build a police station",
        "Dispatch is waiting. Prepare a station plan for the affected district.",
        kind === "fire" ? "paletteFire" : "palettePolice", services,
      );
    if (pending.length)
      return construction(ctx, pending, projects.length - pending.length, projects.length);
    if (paused)
      return advice("M5 · Safety", "Resume emergency response",
        "Press Play to allow dispatch and emergency travel.", "planPause");
    return advice("M5 · Safety", incident.status === "waiting" ? "Check emergency coverage" : "Response underway",
      incident.status === "waiting"
        ? "Check station staffing, power, water and road access. A busy station must finish its current trip."
        : "Emergency crews are on their way.", "servicesTool", services);
  }
  const urgentEvent = city.world_events?.events.find(event => event.phase === "active" && (event.kind === "flood" || event.kind === "fire" || event.kind === "industrial_explosion"));
  if (!ctx.directiveReady && urgentEvent && !pending.some(p => p.work === "recovery")) {
    if (urgentEvent.kind === "flood") return advice(
      "E1 · World events", "Recover flooded infrastructure",
      "A river flood is active. Review the affected area in Events and assess funded recovery work.",
      "paletteRecovery", safety,
    );
    if (urgentEvent.kind === "industrial_explosion") return advice(
      "E3 · World events", "Industrial explosion reported",
      "Inspect the blast footprint, review fire response and fund repairs when the fire is contained.",
      `worldEvent-${urgentEvent.id}`,
    );
    return advice(
      "E1 · World events", "Building fire reported",
      "Inspect the fire in Event Center, then review emergency response and building repair.",
      `worldEvent-${urgentEvent.id}`,
    );
  }
  if (city.greenfield && !residents && !plannedHomes && !pending.length) {
    if (!ctx.hasArea)
      return advice(
        "M1 · Planning",
        "Choose a district",
        "Select or draw an area so we can prepare the first neighborhood.",
        "areaPicker",
        "mapToolGroup",
      );
    return advice(
      "M1 · Planning",
      "Plan your first neighborhood",
      "Review the starter plan for 48 homes, 32 jobs, roads and utilities, or open Layout to choose your own district pattern.",
      "guideStarter",
      zoning,
    );
  }
  if (ctx.directiveReady)
    return advice(
      "M1 · Planning",
      "Review your development",
      "Configure the project and review its estimated cost and construction requirements.",
      "assessDirective",
    );
  if (pending.length)
    return construction(
      ctx,
      pending,
      projects.length - pending.length,
      projects.length,
    );
  if (city.terrain?.flooded.length || city.terrain?.closed.length)
    return advice(
      "M7 · Terrain",
      "Recover flooded infrastructure",
      "Flooded plots or closed corridors need recovery work. Select the affected district and prepare a recovery plan.",
      "paletteRecovery",
      safety,
    );
  if (
    city.utilities.power.demand > city.utilities.power.delivered ||
    city.utilities.water.demand > city.utilities.water.delivered
  )
    return advice(
      "M4 · Utilities",
      "Utility supply is insufficient",
      "Electricity " +
        city.utilities.power.delivered +
        "/" +
        city.utilities.power.demand +
        " · Water " +
        city.utilities.water.delivered +
        "/" +
        city.utilities.water.demand +
        ". Review and reinforce the network.",
      ctx.utilityOpen ? "utilityDirective" : "utilityTool",
      utilities,
    );
  if (
    city.treasury < city.committed ||
    (city.strategy.forecast_30_days < 0 && city.strategy.history.length > 1)
  )
    return advice(
      "M6 · Finance",
      "Review city finances",
      "The budget or 30-day cash forecast needs attention. Review costs, revenues and commitments before expanding.",
      ctx.financeOpen ? "budgetTab" : "financeTool",
      manage,
    );
  if (!residents && plannedHomes)
    return advice(
      "M2 · Occupancy",
      "Welcome the first residents",
      "Projects are complete. Keep time running so households can move in. If the city remains empty, inspect utility and job access.",
      paused ? "planPause" : ctx.speed < 4 ? "speed4" : undefined,
    );
  const facilities = Object.values(city.services.facilities);
  const clinicCapacity = facilities
    .filter((f) => f.kind === "clinic")
    .reduce((sum, f) => sum + f.staffed_capacity, 0);
  const schoolCapacity = facilities
    .filter((f) => f.kind === "school")
    .reduce((sum, f) => sum + f.staffed_capacity, 0);
  if (city.services.patients > clinicCapacity)
    return advice(
      "M5 · Civic services",
      "Residents need healthcare",
      city.services.patients +
        " patients and " +
        clinicCapacity +
        " staffed clinic capacity. Review staffing and access or plan a clinic.",
      facilities.some((f) => f.kind === "clinic" && f.staff < f.capacity / 4)
        ? "servicesTool"
        : "paletteClinic",
      services,
    );
  if (city.services.students > schoolCapacity && residents > 0)
    return advice(
      "M5 · Civic services",
      "Provide education",
      city.services.students +
        " students and " +
        schoolCapacity +
        " staffed school capacity. Review staffing and access or plan a school.",
      facilities.some((f) => f.kind === "school" && f.staff < f.capacity / 8)
        ? "servicesTool"
        : "paletteSchool",
      services,
    );
  if (city.utilities.waste.stored.some((n) => n >= 80))
    return advice(
      "M4 · Waste",
      "Uncollected waste",
      "Waste is accumulating at buildings. Plan a connected waste facility or review collection capacity.",
      "paletteWaste",
      utilities,
    );
  if (city.logistics.shipments.some((s) => s.state === "blocked"))
    return advice(
      "M3 · Freight",
      "Freight needs attention",
      "A shipment is blocked. Inspect freight and restore road access.",
      ctx.logisticsOpen ? "paletteStreets" : "logisticsTool",
      ctx.logisticsOpen ? transport : manage,
    );
  if (city.buses.routes.some((r) => r.blocked))
    return advice(
      "M4 · Transit",
      "Transit route interrupted",
      "A shuttle route is blocked. Inspect road access in the transport report.",
      "transitTool",
      transport,
    );
  const damagedBuildings = city.sites.filter((site) => site.kind >= 0 && site.condition < 80).length;
  if (damagedBuildings)
    return advice(
      "M4 · Maintenance",
      "Repair damaged buildings",
      `${damagedBuildings} building${damagedBuildings === 1 ? " is" : "s are"} below 80% condition. ${facilities.some((f) => f.kind === "maintenance") ? "Plan urgent repairs or review maintenance crew coverage." : "Build a maintenance center for ongoing repairs or repair the affected district."}`,
      "paletteRepair",
      safety,
    );
  const day = city.strategy.history.at(-1);
  const stage = city.strategy.stage;
  const milestone =
    stage === "settlement"
      ? { name: "Town", residents: 64, homes: 32, employed: 16 }
      : stage === "town"
        ? { name: "City", residents: 200, homes: 100, employed: 100 }
        : stage === "city"
          ? { name: "Metropolis", residents: 750, homes: 375, employed: 375 }
          : undefined;
  if (day && milestone) {
    if (
      day.housing < milestone.homes ||
      (residents < milestone.residents && day.housing <= day.occupied)
    )
      return advice(
        "M6 · Progression",
        "Build additional homes",
        milestone.name +
          " progression requires " +
          milestone.residents +
          " residents and " +
          milestone.homes +
          " occupied homes. Expand serviced housing.",
        "buildHomes",
        zoning,
      );
    if (residents >= milestone.residents && day.employed < milestone.employed)
      return advice(
        "M6 · Progression",
        "Create more employment",
        day.employed +
          "/" +
          milestone.employed +
          " employed residents at the last daily update. Add accessible jobs and let residents take them.",
        "buildJobs",
        zoning,
      );
    if (
      stage === "town" &&
      residents >= 200 &&
      day.occupied >= 100 &&
      day.employed >= 100
    ) {
      if (!city.services.school_visits)
        return advice(
          "M5 · Civic services",
          "Enable school attendance",
          "City progression requires actual school visits. Review school access and staffing.",
          facilities.some((f) => f.kind === "school")
            ? "servicesTool"
            : "paletteSchool",
          services,
        );
      if (!city.services.clinic_visits)
        return advice(
          "M5 · Civic services",
          "Enable clinic visits",
          "City progression requires actual completed clinic visits. Review clinic access and staffing.",
          facilities.some((f) => f.kind === "clinic")
            ? "servicesTool"
            : "paletteClinic",
          services,
        );
    }
    if (stage === "city" && residents >= 750 && day.satisfaction < 55)
      return advice(
        "M5 · Quality of life",
        "Improve resident satisfaction",
        day.satisfaction +
          "/55 satisfaction at the last daily update. Inspect civic access and environmental conditions.",
        "servicesTool",
        services,
      );
  }
  if (stage === "settlement") {
    if (paused)
      return advice(
        "M0 · Time",
        "Continue city development",
        residents.toLocaleString() +
          " residents live here. Resume the clock to update occupancy, jobs and progression.",
        "planPause",
      );
    return advice(
      "M6 · Progression",
      "Grow your settlement",
      residents.toLocaleString() +
        "/64 residents. Town requires 32 occupied homes, 16 employed residents and 90% utility coverage. Review Goals for daily progress.",
      ctx.goalViewOpen
        ? ctx.speed < 4
          ? "speed4"
          : undefined
        : ctx.financeOpen
          ? "goalTab"
          : "financeTool",
      manage,
    );
  }
  if (ctx.hasArea && streetscapeDemand(city) > 0 && city.treasury > city.committed) {
    return advice("Urban finishes", "Improve streets and building frontage", "Your earned city stage allows better pavement and landscaping. Assess the selected district and approve funded improvements.", "paletteStreetscape", transport);
  }
  return advice(
    "M8 · Expansion",
    "Explore beyond your city",
    "Use the district map to plan local city expansion and future layouts, or survey regional sites and develop the space program.",
    "regionTool",
  );
}
