import { activeProfile } from "./profiles";
import { normalizeRules } from "./profile-rules";

export type RenderResolution = "auto" | "full" | "half";

function readPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Preferences remain available in memory for the current session.
  }
}

const savedResolution = readPreference("pexil-render-resolution");
let rendering: RenderResolution =
  savedResolution === "full" || savedResolution === "half"
    ? savedResolution
    : "auto";
let advisorMinimized = readPreference("pexi-minimized") === "true";
let buildingDamage = readPreference("pexil-building-damage") !== "false";

export function renderResolution() {
  return rendering;
}

export function setRenderResolution(resolution: RenderResolution) {
  rendering = resolution;
  writePreference("pexil-render-resolution", resolution);
}

export function isAdvisorMinimized() {
  return activeProfile ? !normalizeRules(activeProfile.profile.rules).advisor : advisorMinimized;
}

export function setAdvisorMinimizedPreference(minimized: boolean) {
  if (activeProfile) {
    activeProfile.profile.rules = { ...normalizeRules(activeProfile.profile.rules), advisor: !minimized };
    return;
  }
  advisorMinimized = minimized;
  writePreference("pexi-minimized", String(minimized));
}

export function buildingDamageEnabled() {
  return activeProfile ? normalizeRules(activeProfile.profile.rules).buildingDamage : buildingDamage;
}

export function setBuildingDamagePreference(enabled: boolean) {
  if (activeProfile) {
    activeProfile.profile.rules = { ...normalizeRules(activeProfile.profile.rules), buildingDamage: enabled };
    return;
  }
  buildingDamage = enabled;
  writePreference("pexil-building-damage", String(enabled));
}
