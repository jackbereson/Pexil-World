export const themeOptions = [
  ["mars", "Mars Colony"],
  ["cyber", "Cyber Neon"],
  ["terra", "Terra Green"],
  ["retro", "Retro Pixel"],
  ["orbital", "Orbital Command"],
] as const;

export type ThemeId = (typeof themeOptions)[number][0];

let active: ThemeId = "mars";
let cachedPalette: ReturnType<typeof readPalette> | undefined;

export function applyTheme(value: string): ThemeId {
  active = themeOptions.find(([id]) => id === value)?.[0] ?? "mars";
  document.documentElement.dataset.theme = active;
  cachedPalette = undefined;
  try {
    localStorage.setItem("pexil-theme", active);
  } catch {
    // The in-memory theme remains active if storage is unavailable.
  }
  return active;
}

export function initializeTheme(): ThemeId {
  let saved = "mars";
  try {
    saved = localStorage.getItem("pexil-theme") ?? "mars";
  } catch {
    // The default theme remains available.
  }
  return applyTheme(saved);
}

function readPalette() {
  const style = getComputedStyle(document.documentElement);
  const read = (role: string) => style.getPropertyValue(role).trim();
  return {
    id: active,
    panel: read("--ui-panel"),
    control: read("--ui-control"),
    border: read("--ui-border"),
    text: read("--ui-text"),
    muted: read("--ui-muted"),
    accent: read("--accent"),
    accentText: read("--ui-accent-text"),
    selection: read("--ui-selection"),
    success: read("--ui-success"),
    warning: read("--ui-warning"),
    construction: read("--ui-construction"),
    danger: read("--ui-danger"),
    info: read("--ui-info"),
    road: {
      empty: read("--ui-road-empty"),
      light: read("--ui-road-light"),
      medium: read("--ui-road-medium"),
      heavy: read("--ui-road-heavy"),
      closed: read("--ui-road-closed"),
      blocked: read("--ui-road-blocked-mark"),
      arrow: read("--ui-road-arrow"),
      selected: read("--ui-road-selected"),
    },
    dataLow: read("--ui-data-low"),
    masterPlan: read("--ui-master-plan"),
    zone: {
      residential: read("--ui-zone-residential"),
      employment: read("--ui-zone-employment"),
      industry: read("--ui-zone-industry"),
    },
    service: {
      school: read("--ui-service-school"),
      clinic: read("--ui-service-clinic"),
      fire: read("--ui-service-fire"),
      police: read("--ui-service-police"),
      park: read("--ui-service-park"),
      maintenance: read("--ui-service-maintenance"),
    },
    network: {
      power: read("--ui-network-power"),
      water: read("--ui-network-water"),
      selected: read("--ui-network-selected"),
    },
    fontUi: read("--font-ui"),
    fontData: read("--font-data"),
  };
}

/** Read CSS's authoritative UI palette for canvas labels and map overlays. */
export function themePalette() {
  return (cachedPalette ??= readPalette());
}
