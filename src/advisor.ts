import type { Campaign, MapScale } from "./campaign.ts";
import type { ManagedCity, Project, Proposal } from "./management.ts";

export type Advice = {
  phase: string;
  title: string;
  message: string;
  target?: string;
  category?: string;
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

function construction(
  ctx: AdvisorContext,
  pending: Project[],
  complete: number,
  total: number,
): Advice {
  const { city, paused, speed } = ctx;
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

export function cityAdvice(ctx: AdvisorContext): Advice {
  const { city, residents, proposal, paused } = ctx;
  if (ctx.scale !== "city") return regionAdvice(ctx);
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
  const projects = city.plans
    .flatMap((p) => p.projects)
    .filter((p) => p.status !== "cancelled");
  const pending = projects.filter((p) => p.status !== "complete");
  const plannedHomes = projects.some((p) => p.work === "housing");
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
      "The starter plan includes 48 homes, 32 jobs, roads and utilities. Review it to begin development.",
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
  const incident = city.services.incidents.find((i) => i.status === "waiting");
  if (incident) {
    const kind = incident.kind === "fire" ? "fire" : "police";
    return advice(
      "M5 · Safety",
      "Emergency response needed",
      "A " +
        incident.kind +
        " incident is waiting for a response. Inspect civic service access and staffing.",
      facilities.some((f) => f.kind === kind)
        ? "servicesTool"
        : kind === "fire"
          ? "paletteFire"
          : "palettePolice",
      services,
    );
  }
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
  if (city.sites.some((site) => site.kind >= 0 && site.condition < 80))
    return advice(
      "M4 · Maintenance",
      "Repair damaged buildings",
      "Building condition is below 80%. Plan repairs in the affected district.",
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
  return advice(
    "M8 · Expansion",
    "Explore beyond your city",
    "Survey regional sites, establish connections or develop the research and orbital program.",
    "regionTool",
  );
}
