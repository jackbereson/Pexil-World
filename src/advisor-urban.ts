import type { Advice } from "./advisor.ts";
import type { Family, ManagedCity } from "./management.ts";
import type { Area } from "./planning.ts";
import { pitch } from "./world.ts";
import {
  layoutStyles,
  type LayoutCandidate,
  type LayoutStyle,
} from "./urban-layout.ts";

const styleGuidance: Record<LayoutStyle, string> = {
  classic_grid:
    "Regular blocks make access and later extensions straightforward. Compare road cost and usable plots.",
  cross:
    "Use the two main avenues to connect a civic center. Keep access open beyond the central crossing.",
  linear_transit_spine:
    "Concentrate homes and jobs along a transport axis. Check connections at both ends.",
  polycentric:
    "Distribute growth among connected local centers. Compare the cost of linking the hubs.",
  staggered_brick_grid:
    "Stagger local blocks while retaining through routes. Check frontage and access at offset junctions.",
  superblocks:
    "Use fewer through streets around larger blocks. Check that inner plots still have legal access.",
  concentric_squares:
    "Grow around a central square in connected bands. Leave room for later belts.",
  ladder_avenues:
    "Connect parallel avenues with short cross streets. Check both ends of the ladder.",
  green_finger:
    "Alternate developed blocks and open corridors. Preserve room for parks and connecting streets.",
  diagonal_boulevards:
    "Use diagonal avenues to connect distant areas. Check the resulting irregular parcels.",
  bagua:
    "Arrange octagonal rings and connected gates around a center. Allow space for the next ring.",
  hexagonal_honeycomb:
    "Use repeated hexagonal blocks. Compare usable building pads and boundary connections.",
  rotated_diamond_grid:
    "Rotate the street grid to fit the district. Review connections and narrow edge parcels.",
  triangular_mesh:
    "Use a connected network of triangular blocks. Check the building pads at acute corners.",
  herringbone:
    "Branch angled streets from a main spine. Keep the spine connected to existing access.",
  octagon_square_lattice:
    "Mix octagonal and square blocks. Compare the distribution of usable parcels.",
  star_citadel:
    "Create a strong central landmark and radial points. Check that the connecting streets form a usable network.",
  rotational_pinwheel:
    "Rotate branches around a center. Review connections between the branches and their outer ends.",
  trident_avenues:
    "Organize development around three main avenues. Check that the branches have connected local access.",
  fishbone:
    "Feed local streets from one main corridor. Check the connector and remaining land for later branches.",
  ring_radial:
    "Connect radial streets with circular belts around a center. Leave room for future rings.",
  garden_city:
    "Arrange neighborhoods around open space and connected loops. Compare capacity and land reserved for public use.",
  radial_fan:
    "Spread streets from one center into a sector. Check access at its narrow end and outer edge.",
  spiral_boulevard:
    "Develop along a curved main axis. Check how local connections join successive turns.",
  twin_rings:
    "Connect two ring-shaped centers. Compare the access and construction cost between them.",
  crescent:
    "Follow a curved urban frontage with connected branches. Keep access available at the ends.",
  braided_corridors:
    "Use parallel, interconnected corridors. Compare cross-connections and usable land between them.",
  waterfront:
    "Follow surveyed banks and legal bridge locations. Review protected land, crossings and flood exposure.",
  organic:
    "Follow the surveyed terrain. Review access, irregular parcels and any grading or bridge work.",
  canal_city:
    "Use the existing surveyed canals and bridge approaches. Check dry land and connected routes.",
  archipelago:
    "Develop connected island hubs. Review bridge dependencies and access before committing buildings.",
  hillside_terraces:
    "Follow elevation bands and connect terraces. Review grades and earthwork costs.",
  canyon:
    "Develop along stable canyon shelves and surveyed crossings. Check access and land constraints.",
  crater_habitat:
    "Arrange habitats within the surveyed crater. Review access, utilities and colony supply needs.",
  spaceport_industrial_spine:
    "Keep freight, industrial and launch access organized along a spine. Review actual project prerequisites.",
  hybrid:
    "Combine two geometric patterns. Choose complementary districts and check their shared network.",
};

const expansionGuidance = {
  directional: "Extend from the selected district toward available land.",
  continuation:
    "Continue the district's stored pattern, spacing and orientation where the survey permits.",
  ring: "Wrap the developed core with an outer belt using ring geometry.",
  corridor: "Extend a transport spine with connected development along it.",
  satellite: "Create a separate center with a connection to the existing city.",
  infill:
    "Develop eligible vacant plots inside the selected area, retaining existing streets.",
  redevelopment:
    "Review same-use density upgrades to existing buildings and their service requirements.",
  road_redevelopment:
    "Review safe widening of commissioned streets and the cost of the works.",
  demolition:
    "Review clearance of vacant housing. Occupied and protected sites require other mechanics.",
};
export type UrbanGrowthMode = keyof typeof expansionGuidance;

export type UrbanAdvisorContext =
  | {
      phase: "review";
      candidates: LayoutCandidate[];
      selected: number;
      master?: number | null;
      reserve: boolean;
      error?: string;
    }
  | {
      phase: "configure";
      page: string;
      family: Family;
      style: string;
      available: string[];
      expansion?: string;
      master?: number | null;
      error?: string;
    }
  | {
      phase: "district";
      area: Area;
      size: number;
      mode: UrbanGrowthMode;
      direction: string;
      showMaster: boolean;
      error?: string;
    };

function advise(
  phase: string,
  title: string,
  message: string,
  target?: string,
): Advice {
  return { phase: `U · ${phase}`, title, message, target };
}

function recommendedStyle(
  city: ManagedCity,
  family: Family,
  available: string[],
): LayoutStyle {
  const survey = city.terrain && city.urban?.survey;
  const terrainStyle: Partial<
    Record<NonNullable<ManagedCity["urban"]>["survey"], LayoutStyle>
  > = {
    river: "waterfront",
    canals: "canal_city",
    archipelago: "archipelago",
    hillside: "hillside_terraces",
    canyon: "canyon",
    crater: "crater_habitat",
  };
  const preferred =
    family === "spaceport" || family === "industry"
      ? "spaceport_industrial_spine"
      : (survey && terrainStyle[survey]) ||
        (family === "transport"
          ? "linear_transit_spine"
          : family === "employment"
            ? "polycentric"
            : "classic_grid");
  return available.includes(preferred) ? preferred : "classic_grid";
}

function review(
  ctx: Extract<UrbanAdvisorContext, { phase: "review" }>,
): Advice {
  const current = ctx.candidates[ctx.selected];
  if (!current)
    return advise(
      "Layout",
      "Review the layout",
      "Generate connected alternatives to compare.",
      "reviseProposal",
    );
  const { proposal } = current;
  const feasible = ctx.candidates.flatMap((candidate, index) =>
    candidate.proposal.blockers.length ? [] : [{ candidate, index }],
  );
  const better = feasible
    .filter(
      ({ candidate }) =>
        proposal.blockers.length ||
        (candidate.proposal.capacity >= proposal.capacity &&
          candidate.proposal.cost < proposal.cost),
    )
    .sort(
      (a, b) =>
        Number(b.candidate.proposal.capacity >= proposal.capacity) -
          Number(a.candidate.proposal.capacity >= proposal.capacity) ||
        a.candidate.proposal.cost - b.candidate.proposal.cost ||
        b.candidate.proposal.capacity - a.candidate.proposal.capacity,
    )[0];
  if (ctx.error)
    return advise(
      "Layout",
      "Reassess the layout",
      `${ctx.error}. Revise and generate a fresh assessment before proceeding.`,
      "reviseProposal",
    );
  if (proposal.blockers.length && !better)
    return advise(
      "Layout",
      "Revise the layout",
      `${proposal.blockers[0]}. Change the area, pattern, target or budget and assess again. You can retain a future concept for later review.`,
      "reviseProposal",
    );
  if (better)
    return advise(
      "Layout",
      "Compare a feasible alternative",
      `Variant ${better.index + 1} has assessed capacity ${better.candidate.proposal.capacity} and costs ${better.candidate.proposal.cost.toLocaleString()}. Compare its streets and work before choosing.`,
      `layout-variant-${better.index}`,
    );
  const details = `Variant ${ctx.selected + 1} has ${current.new_roads} new streets, assessed capacity ${proposal.capacity} and estimated cost ${proposal.cost.toLocaleString()}.`;
  const future = ctx.master
    ? "Save again to revise the future plan, or approve the reassessed work."
    : "Approve to fund construction, or save as a future master plan.";
  return advise(
    ctx.master ? "Master plan" : "Layout",
    "Review the selected layout",
    `${details} ${future} ${ctx.reserve ? "Reservation keeps eligible land available for the future plan." : "Enable reservation if you want to protect eligible future land."}`,
    ctx.reserve ? "saveMasterPlan" : "approveProposal",
  );
}

// This compares room in the surveyed map only. Rust still checks land,
// access, terrain, reservations and the requested scale during assessment.
function directionHint(
  ctx: Extract<UrbanAdvisorContext, { phase: "district" }>,
): string {
  const low = (1 - ctx.size / 2) * pitch;
  const high = low + ctx.size * pitch;
  const x = ctx.area.polygon.map((p) => p[0]);
  const z = ctx.area.polygon.map((p) => p[1]);
  const room = {
    east: high - Math.max(...x),
    west: Math.min(...x) - low,
    north: Math.min(...z) - low,
    south: high - Math.max(...z),
  };
  const [best, distance] = Object.entries(room).sort((a, b) => b[1] - a[1])[0];
  const selected = Math.min(
    ...ctx.direction
      .split("_")
      .map((direction) => room[direction as keyof typeof room]),
  );
  return distance >= selected + pitch
    ? ` ${best[0].toUpperCase() + best.slice(1)} has more room within the survey boundary.`
    : "";
}

export function urbanAdvice(
  city: ManagedCity,
  ctx: UrbanAdvisorContext,
): Advice | undefined {
  if (ctx.phase === "review") return review(ctx);
  if (ctx.phase === "configure") {
    if (ctx.error)
      return advise(
        "Layout",
        "Adjust the layout",
        `${ctx.error}. Change the pattern, spacing, orientation or area, then assess again.`,
        "assessDirective",
      );
    if (!ctx.style || !ctx.available.includes(ctx.style)) {
      const suggested = recommendedStyle(city, ctx.family, ctx.available);
      const name =
        layoutStyles.find(([style]) => style === suggested)?.[1] ?? suggested;
      return advise(
        "Layout",
        "Choose an urban pattern",
        `${ctx.style ? "This pattern is unavailable for the current survey. " : ""}Try ${name} for this survey and development type. ${styleGuidance[suggested]} Assess to check feasibility.`,
        "layoutControls",
      );
    }
    const name =
      layoutStyles.find(([style]) => style === ctx.style)?.[1] ?? ctx.style;
    const guidance =
      styleGuidance[ctx.style as LayoutStyle] ??
      "Compare connected alternatives on the selected land.";
    const origin = ctx.master
      ? "Review the saved pattern and adjust it if needed. "
      : ctx.expansion
        ? "The survey suggested this area and pattern. You may adjust them. "
        : "";
    const phase = ctx.master
      ? "Master plan"
      : ctx.expansion
        ? "City expansion"
        : "Layout";
    if (ctx.page === "layout")
      return advise(
        phase,
        name,
        `${origin}${guidance} Open Layout details to set spacing, rotation and seed${ctx.style === "hybrid" ? " and both component patterns" : ""}.`,
        "layoutDetailsTab",
      );
    return advise(
      phase,
      "Assess the layout",
      `${origin}${ctx.style === "hybrid" ? "Choose two component patterns. " : ""}Compact spacing adds closer blocks; rotation aligns streets and the seed changes the variation. Review target and budget, then assess connected alternatives.`,
      "assessDirective",
    );
  }
  if (ctx.error)
    return advise(
      "City expansion",
      "Adjust the expansion survey",
      `${ctx.error}. Review the source district, direction, scale and growth mode, then try again.`,
      "surveyExpansion",
    );
  const future = city.urban?.future ?? [];
  const saved = future.find((entry) => entry.area.id === ctx.area.id);
  if (saved)
    return advise(
      "Master plan",
      "Review your future district",
      `${saved.area.name} has ${saved.reserved.length} reserved plots. Review the saved layout to reassess costs, revise or approve it. Release the plan to free its reservations.`,
      `master-review-${saved.id}`,
    );
  const established =
    city.sites.some((site) => site.kind >= 0) ||
    !!city.serviced?.length ||
    city.urban?.streets.some((street) => street.commissioned) ||
    city.plans.some((plan) =>
      plan.projects.some(
        (project) =>
          ["access", "transport", "urban_access"].includes(project.work) &&
          project.status !== "cancelled",
      ),
    );
  if (!established) return undefined;
  const existing = city.urban?.districts
    .slice()
    .reverse()
    .find((district) => district.area.id === ctx.area.id);
  const continuation =
    ctx.mode === "directional" && existing
      ? ["bagua", "ring_radial", "concentric_squares"].includes(existing.style)
        ? " Try Outer ring to extend the existing rings."
        : " Try Continue district pattern to retain its geometry."
      : "";
  const direction =
    ["directional", "corridor", "satellite"].includes(ctx.mode) ||
    (ctx.mode === "continuation" &&
      !["bagua", "ring_radial", "concentric_squares"].includes(
        existing?.style ?? "",
      ))
      ? ` Choose a scale and survey the ${ctx.direction.replaceAll("_", "-")} direction.${directionHint(ctx)}`
      : "";
  const master = future.length
    ? ` Use Review layout for any of ${future.length} future plan${future.length === 1 ? "" : "s"}${ctx.showMaster ? "." : ", or show them on the map."}`
    : " Save a feasible future layout to plan later phases.";
  return advise(
    "City expansion",
    "Plan the next district",
    `${expansionGuidance[ctx.mode]}${direction}${continuation} Plan expansion surveys the area before you assess costs.${master}`,
    "surveyExpansion",
  );
}
