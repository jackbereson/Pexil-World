import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "../style.css";
import "./themes.css";
import "./game-menu.css";
import { initializeGameMenu } from "./game-menu";
import { adoptSession, openProfile } from "./profiles";

const params = new URLSearchParams(location.search);
const explicitSession = [
  "mode",
  "size",
  "map",
  "scenario",
  "population",
  "perf",
].some((key) => params.has(key));
let frontMenu =
  (!explicitSession && !params.has("profile")) || params.has("exit");
let startupError = "";
if (!frontMenu) {
  const id = params.get("profile");
  try {
    if (id) await openProfile(id);
    else if (!params.has("perf") && !params.has("population"))
      await adoptSession(params);
  } catch (error) {
    // Never launch a fresh world over a missing or unreadable profile.
    if (id) {
      frontMenu = true;
      history.replaceState(null, "", "?");
    }
    startupError = `Profile unavailable: ${String(error)}`;
  }
}
initializeGameMenu(frontMenu, params.has("exit"), startupError);
if (!frontMenu) void import("../main.ts");
