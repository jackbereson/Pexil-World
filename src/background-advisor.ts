import {
  AutomaticDistrictFailures,
  automaticAction,
  automaticDistrict,
  automaticFundingPolicy,
  automaticPlacementState,
  canAutoApprove,
  constructionFunds,
  noAutomaticPlacement,
} from "./advisor-auto.ts";
import { cityAdvice } from "./advisor.ts";
import { buildSpec } from "./build-templates.ts";
import type { Directive, ManagedCity, Proposal } from "./management.ts";
import {
  planForAdvice,
  recommendedRepairDistrict,
  type QuickPlan,
} from "./overview.ts";
import { rectangle } from "./planning.ts";
import { finishTier } from "./surface-materials.ts";
import { pitch } from "./world.ts";

type Execute = (command: object) => unknown;

/** Bounded daily Auto decisions for settlements whose city editor is offscreen. */
export class BackgroundAdvisor {
  private cursor = 0;
  private failed = new Map<string, string>();
  private districtFailures = new AutomaticDistrictFailures();
  private cooldown = new Map<string, number>();
  private policyDay = new Map<string, number>();

  advance(execute: Execute, day: number) {
    const cities = execute({
      command: "campaign_auto_states",
      offset: this.cursor,
    }) as ManagedCity[];
    if (!cities.length) return;
    for (const city of cities) {
      try {
        this.decide(execute, city, day);
      } catch {
        /* Normal reassessment on the next confirmed day. */
      }
    }
    this.cursor += cities.length;
  }

  private decide(execute: Execute, city: ManagedCity, day: number) {
    const manage = (action: object) =>
      execute({ command: "campaign_manage_city", city: city.id, action });
    const size = city.size ?? Math.sqrt(city.sites.length);
    const residents = city.strategy.history.at(-1)?.residents ?? 0;
    const advice = cityAdvice({
      city,
      residents,
      paused: false,
      speed: 4,
      hasArea: !!city.areas.length,
      logisticsOpen: false,
      portfolioOpen: false,
      financeOpen: false,
      utilityOpen: false,
      followingShipment: null,
      editing: false,
      scale: "city",
      location: city.id,
    });
    if (advice.promote !== undefined) {
      manage({
        command: "prioritize",
        plan_id: advice.promote,
        priority: 5,
        revision: city.revision,
      });
      return;
    }
    const intent = (plan: QuickPlan) =>
      `${city.id}/${plan.family}/${plan.service ?? ""}/${plan.utility ?? ""}`;
    const decision = automaticAction(
      city,
      advice,
      advice.target === "guideStarter"
        ? { family: "residential", target: 48 }
        : planForAdvice(advice, city),
      (plan) => {
        const key = intent(plan);
        return (
          (this.cooldown.get(key) ?? 0) <= day &&
          this.failed.get(key) !== automaticPlacementState(city)
        );
      },
      day >= (this.policyDay.get(city.id) ?? -3) + 3,
    );
    if (decision.policy) {
      manage({
        command: "policy",
        revision: city.revision,
        policy: decision.policy,
      });
      this.policyDay.set(city.id, day);
      return;
    }
    const plan = decision.plan;
    if (!plan || !constructionFunds(city)) return;
    let target =
      plan.target ??
      buildSpec(plan.family, plan.service ?? "school", plan.utility ?? "both")
        .presets[1];
    const edge = (1 - size / 2) * pitch,
      whole = {
        id: "free-placement",
        name: "Entire city",
        polygon: rectangle(
          edge,
          edge,
          edge + size * pitch,
          edge + size * pitch,
        ),
      };
    let surveyed = false;
    let area =
      plan.areaId === whole.id
        ? whole
        : city.areas.find((a) => a.id === plan.areaId);
    if (plan.family === "repair") {
      const repair = recommendedRepairDistrict(
        city,
        area ? [area] : [...city.areas, whole],
        size,
      );
      if (!repair) return;
      area = repair.area;
      target = repair.target;
    } else if (
      !area &&
      [
        "residential",
        "employment",
        "industry",
        "logistics",
        "service",
        "waste",
        "utility",
      ].includes(plan.family)
    ) {
      const failed = this.districtFailures.areas(intent(plan), size, day);
      const selection = automaticDistrict(
        city,
        plan,
        target,
        city.areas,
        size,
        new Int32Array(0),
        whole,
        failed,
      );
      if (!selection) {
        if (!failed.length) this.failed.set(intent(plan), automaticPlacementState(city));
        this.cooldown.set(intent(plan), day + 2);
        return;
      }
      area = selection.area;
      target = selection.target;
      surveyed = plan.family !== "utility";
    }
    const directive: Directive = {
      area: area ?? whole,
      family: plan.family,
      target,
      starter_jobs: advice.target === "guideStarter" ? 32 : 0,
      service: plan.service ?? "school",
      utility: plan.utility === "both" ? null : plan.utility,
      budget: constructionFunds(city),
      levels:
        plan.family === "streetscape" ? finishTier(city.strategy.stage) + 1 : plan.levels??2,
      priority: plan.priority ?? 3,
      private_growth: false,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
    };
    const proposal = manage({ command: "assess", directive }) as Proposal;
    if (canAutoApprove(city, proposal)) {
      manage({ command: "approve", proposal });
      return;
    }
    const policy = automaticFundingPolicy(city, proposal);
    if (policy) {
      manage({ command: "policy", revision: city.revision, policy });
      return;
    }
    if (noAutomaticPlacement(proposal)) {
      if (surveyed && area) this.districtFailures.record(intent(plan), area, size, day);
      else this.failed.set(intent(plan), automaticPlacementState(city));
    }
    this.cooldown.set(intent(plan), day + 2);
  }
}
