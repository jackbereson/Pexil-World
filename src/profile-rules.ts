export const difficulties = ["Relaxed", "Standard", "Challenging", "Custom"] as const;
export const eventGroups = [
  ["weather", "Weather and seasons", "Weather forecast and local conditions"],
  ["disasters", "Natural disasters", "Flood forecasts, alerts and recovery"],
  ["incidents", "Fire, explosions and safety incidents", "Active"],
  ["health", "Health and demographic events", "Health and housing pressure"],
  ["culture", "Festivals, tourism and sports", "Commissioned venue sessions"],
  ["governance", "Governance and labor relations", "Policy and district alerts"],
  ["economy", "Economic crises", "Budget and supply alerts"],
  ["planetary", "Regional and planetary events", "Life-support alerts"],
] as const;
export type EventGroup = (typeof eventGroups)[number][0];
export type Difficulty = (typeof difficulties)[number];
export type Intensity = "low" | "normal" | "high";
export type ProfileRules = {
  difficulty: Difficulty;
  frequency: Intensity;
  severity: Intensity;
  support: Intensity;
  wear: Intensity;
  buildingDamage: boolean;
  advisor: boolean;
  criticalPause: boolean;
  initialSpeed: 0 | 1 | 2 | 4;
  events: Record<EventGroup, boolean>;
};

export function presetRules(difficulty: Difficulty = "Standard"): ProfileRules {
  const relaxed = difficulty === "Relaxed";
  const challenging = difficulty === "Challenging";
  const intensity = relaxed ? "low" : challenging ? "high" : "normal";
  return {
    difficulty,
    frequency: intensity,
    severity: intensity,
    wear: intensity,
    support: relaxed ? "high" : challenging ? "low" : "normal",
    buildingDamage: true,
    advisor: true,
    criticalPause: true,
    initialSpeed: 1,
    events: Object.fromEntries(eventGroups.map(([id]) => [id, true])) as ProfileRules["events"],
  };
}

export const maxStartingBudget = 10_000_000_000;

export function presetBudget(difficulty: Difficulty) {
  return difficulty === "Relaxed" ? 4_000_000_000 : difficulty === "Challenging" ? 1_000_000_000 : 2_000_000_000;
}

/** Older profiles have no rules. Validate each field before using it in a worker. */
export function normalizeRules(value?: unknown): ProfileRules {
  const base = presetRules();
  if (!value || typeof value !== "object") return base;
  const raw = value as Partial<ProfileRules>;
  const intensity = (candidate: unknown): Intensity => candidate === "low" || candidate === "high" ? candidate : "normal";
  return {
    difficulty: difficulties.includes(raw.difficulty as Difficulty) ? raw.difficulty! : base.difficulty,
    frequency: intensity(raw.frequency),
    severity: intensity(raw.severity),
    support: intensity(raw.support),
    wear: intensity(raw.wear),
    buildingDamage: raw.buildingDamage !== false,
    advisor: raw.advisor !== false,
    criticalPause: raw.criticalPause !== false,
    initialSpeed: [0, 1, 2, 4].includes(raw.initialSpeed as number) ? raw.initialSpeed! : 1,
    events: Object.fromEntries(eventGroups.map(([id]) => [id, raw.events?.[id] !== false])) as ProfileRules["events"],
  };
}

export function simulationRules(rules: ProfileRules) {
  const level = (value: Intensity) => value === "low" ? 0 : value === "high" ? 2 : 1;
  return {
    frequency: level(rules.frequency),
    incidents: rules.events.incidents,
    severity: level(rules.severity),
    support: level(rules.support),
    wear: level(rules.wear),
    disasters: rules.events.disasters,
    eventGroups: Number(rules.events.health) | Number(rules.events.culture) << 1 | Number(rules.events.governance) << 2 | Number(rules.events.economy) << 3 | Number(rules.events.planetary) << 4 | Number(rules.events.weather) << 5,
    criticalPause: rules.criticalPause,
  };
}
export type SimulationRules = ReturnType<typeof simulationRules>;
