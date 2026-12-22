import {
  buildingDamageEnabled,
  isAdvisorMinimized,
  renderResolution,
  setAdvisorMinimizedPreference,
  setBuildingDamagePreference,
  setRenderResolution,
  type RenderResolution,
} from "./game-settings";
import {
  applyTheme,
  initializeTheme,
  themeOptions,
  type ThemeId,
} from "./theme.ts";

import {
  activeProfile,
  createProfile,
  deleteProfile,
  duplicateProfile,
  listProfiles,
  profileUrl,
  readProfile,
  renameProfile,
  worlds,
  type Profile,
} from "./profiles";
import { formatMoney } from "./money";
import { maxStartingBudget, difficulties, eventGroups, normalizeRules, presetBudget, presetRules, type Difficulty, type ProfileRules } from "./profile-rules";
import { mapSizes } from "./map-sizes";

type Screen =
  "home" | "profiles" | "new" | "settings" | "credits" | "exit" | "exited";
const settingsTabs = ["general", "graphic", "sound", "gameplay"] as const;
type SettingsTab = (typeof settingsTabs)[number];
type Preference = "resolution" | "advisor" | "theme" | "building-damage";
let dialog: HTMLDialogElement;
let screen: Screen;
let inGame = false;
let resumeGame: (() => void) | undefined;
let applyPreference: ((preference: Preference, value?: boolean) => void | Promise<void>) | undefined;
let saveBeforeLeave: (() => Promise<boolean>) | undefined;
let profileList: Profile[] = [];
let changingProfile = false;

const intensityOptions = '<option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option>';
const ruleFields = ["frequency", "severity", "support", "wear"] as const;

function profileFormRules(form: HTMLFormElement): ProfileRules {
  const data = new FormData(form);
  return normalizeRules({
    difficulty: data.get("difficulty"),
    frequency: data.get("frequency"), severity: data.get("severity"),
    support: data.get("support"), wear: data.get("wear"),
    buildingDamage: data.has("buildingDamage"), advisor: data.has("advisor"),
    criticalPause: data.has("criticalPause"), initialSpeed: Number(data.get("initialSpeed")),
    events: Object.fromEntries(eventGroups.map(([id]) => [id, data.has(`event-${id}`)])),
  });
}

function applyDifficulty(form: HTMLFormElement, difficulty: Difficulty) {
  if (difficulty === "Custom") return;
  const rules = presetRules(difficulty);
  (form.elements.namedItem("budget") as HTMLInputElement).value = String(presetBudget(difficulty));
  for (const name of ruleFields)
    (form.elements.namedItem(name) as HTMLSelectElement).value = rules[name];
}

function showSettingsTab(tab: SettingsTab, focus = false) {
  for (const name of settingsTabs) {
    const button = dialog.querySelector<HTMLButtonElement>(
      `#settings-tab-${name}`,
    )!;
    const panel = dialog.querySelector<HTMLElement>(`#settings-panel-${name}`)!;
    const selected = name === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    panel.hidden = !selected;
    if (selected && focus) button.focus();
  }
  const resolution = dialog.querySelector<HTMLInputElement>(
    `[name="render-resolution"][value="${renderResolution()}"]`,
  )!;
  resolution.checked = true;
  dialog.querySelector<HTMLInputElement>("#settingsAdvisor")!.checked =
    !isAdvisorMinimized();
  dialog.querySelector<HTMLInputElement>("#settingsBuildingDamage")!.checked =
    buildingDamageEnabled();
}

function showSelectedTheme(selected: ThemeId) {
  dialog
    ?.querySelectorAll<HTMLButtonElement>("[data-theme-choice]")
    .forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.themeChoice === selected),
      );
    });
}

function show(next: Screen) {
  screen = next;
  dialog
    .querySelectorAll<HTMLElement>("[data-menu-screen]")
    .forEach((panel) => {
      panel.hidden = panel.dataset.menuScreen !== next;
    });
  dialog.dataset.screen = next;
  if (next === "settings") showSettingsTab("general");
  if (next === "profiles") void refreshProfiles();
  dialog
    .querySelector<HTMLElement>(
      `[data-menu-screen="${next}"] button, [data-menu-screen="${next}"] a`,
    )
    ?.focus();
}

async function refreshProfiles() {
  const container = dialog.querySelector<HTMLElement>("#profileList")!;
  const status = dialog.querySelector<HTMLElement>("#profileListStatus")!;
  status.textContent = "Loading profiles…";
  try {
    profileList = await listProfiles();
    container.replaceChildren(
      ...profileList.map((profile) => {
        const card = document.createElement("article");
        card.className = "profile-entry";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "profile-card";
        button.dataset.profileId = profile.id;
        const thumbnail = document.createElement("img");
        thumbnail.alt = "";
        const preview = profile.summary?.thumbnail;
        const world = worlds.find(([name]) => name === profile.world);
        thumbnail.src = typeof preview === "string" && (preview.startsWith("data:image/webp;base64,") || preview.startsWith("data:image/jpeg;base64,"))
          ? preview : `/urban-layouts/${world?.[3] ?? "classic_grid"}.png`;
        const copy = document.createElement("span");
        copy.className = "profile-card-copy";
        const name = document.createElement("strong");
        name.textContent = profile.name;
        const info = document.createElement("small");
        const status =
          profile.id === activeProfile?.profile.id && inGame
            ? "Current profile"
            : profile.revision
              ? new Date(profile.updatedAt).toLocaleString()
              : "New profile";
        const summary = profile.summary;
        const rules = normalizeRules(profile.rules);
        const size = new URLSearchParams(profile.query).get("size") ?? "12";
        info.textContent = `${profile.world} · ${size} × ${size} · ${rules.difficulty}`;
        const city = document.createElement("span");
        city.textContent = summary?.city || profile.cityName;
        const stats = document.createElement("small");
        if (summary) {
          const days = Math.floor(summary.tick / 3600);
          const stage = summary.stage ?? "Sandbox";
          stats.textContent = `${summary.residents.toLocaleString()} residents${summary.treasury === undefined ? "" : ` · ◈ ${formatMoney(summary.treasury)}`} · ${stage[0].toUpperCase()}${stage.slice(1)} · Year ${Math.floor(days / 365) + 1}, Day ${days % 365 + 1}`;
        } else stats.textContent = profile.revision ? "City details available after next save" : "New settlement";
        const time = document.createElement("small");
        time.textContent = profile.revision ? `Last saved ${new Date(profile.updatedAt).toLocaleString()}${status === "Current profile" ? " · Current profile" : ""}` : status;
        const play = document.createElement("span");
        play.className = "profile-continue";
        play.textContent = "Continue →";
        copy.append(name, city, info, stats, time, play);
        button.append(thumbnail, copy);
        const actions = document.createElement("div");
        actions.className = "profile-actions";
        for (const [action, label] of [["rename", "Rename"], ["duplicate", "Duplicate"], ["export", "Export backup"], ["delete", "Delete"]]) {
          const control = document.createElement("button");
          control.type = "button";
          control.dataset.profileAction = action;
          control.dataset.targetProfile = profile.id;
          control.textContent = label;
          if (action === "delete" && profile.id === activeProfile?.profile.id) {
            control.disabled = true;
            control.title = "Exit this profile before deleting it";
          }
          if (action === "export" && !profile.revision) control.disabled = true;
          actions.append(control);
        }
        const details = document.createElement("details");
        details.className = "profile-details";
        const heading = document.createElement("summary");
        heading.textContent = "Game rules";
        const text = document.createElement("p");
        text.textContent = `Frequency ${rules.frequency} · Severity ${rules.severity} · Grants ${rules.support} · Wear ${rules.wear} · Damage ${rules.buildingDamage ? "on" : "off"} · PEXI ${rules.advisor ? "on" : "off"} · Critical pause ${rules.criticalPause ? "on" : "off"} · Starting speed ${rules.initialSpeed ? `${rules.initialSpeed}×` : "paused"}`;
        const events = document.createElement("p");
        events.textContent = `Enabled event groups: ${eventGroups.filter(([id]) => rules.events[id]).map(([, label]) => label).join(", ") || "None"}`;
        details.append(heading, text, events);
        card.append(button, actions, details);
        return card;
      }),
    );
    status.textContent = profileList.length
      ? ""
      : "No profiles yet. Create your first profile to begin.";
  } catch (error) {
    status.textContent = String(error);
  }
}

async function manageProfile(profile: Profile, action: string) {
  if (changingProfile) return;
  changingProfile = true;
  const status = dialog.querySelector<HTMLElement>("#profileListStatus")!;
  try {
    if (action === "rename") {
      const name = window.prompt("Rename profile", profile.name);
      if (name === null) return;
      await renameProfile(profile.id, name);
    } else if (action === "delete") {
      if (!window.confirm(`Delete ${profile.name} and its saved city permanently?`)) return;
      await deleteProfile(profile.id, profile.revision);
    } else {
      if (profile.id === activeProfile?.profile.id && saveBeforeLeave && !(await saveBeforeLeave())) return;
      if (action === "duplicate") await duplicateProfile(profile.id);
      else if (action === "export") {
        const saved = await readProfile(profile.id);
        if (!saved.project) throw Error("This profile has no saved city yet.");
        const url = URL.createObjectURL(new Blob([saved.project], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${profile.name.replace(/[^a-z0-9_-]/gi, "-") || "profile"}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
    await refreshProfiles();
  } catch (error) {
    status.textContent = String(error);
  } finally {
    changingProfile = false;
  }
}

async function enterProfile(profile: Profile) {
  if (changingProfile) return;
  if (profile.id === activeProfile?.profile.id && inGame) {
    dialog.close();
    return;
  }
  changingProfile = true;
  try {
    if (saveBeforeLeave && !(await saveBeforeLeave())) return;
    location.assign(profileUrl(profile));
  } finally {
    changingProfile = false;
  }
}

export function initializeGameMenu(
  frontMenu: boolean,
  exited: boolean,
  startupError = "",
) {
  inGame = !frontMenu;
  dialog = document.createElement("dialog");
  dialog.id = "gameMenu";
  dialog.setAttribute("aria-label", "Pexil World game menu");
  dialog.innerHTML = `
    <div class="menu-layout">
      <div class="menu-brand"><span>PEXIL</span> WORLD<div>ISOMETRIC CITY SIMULATION</div></div>
      <div class="menu-content">
        <div data-menu-screen="home">
          <h1>Main menu</h1>
          <p id="menuStartupError" class="profile-error" role="status"></p>
          <div class="menu-actions">
            ${inGame ? '<button type="button" class="menu-primary" data-menu-action="resume">Resume game <span>→</span></button>' : ""}
            <button type="button" class="${inGame ? "" : "menu-primary"}" data-menu-action="profiles"><img src="/ui-icons/plus.png" alt="">New game <span>→</span></button>
            <button type="button" data-menu-action="settings"><img src="/ui-icons/sliders-horizontal.png" alt="">Settings <span>→</span></button>
            <button type="button" data-menu-action="credits"><img src="/ui-icons/city.png" alt="">Credits <span>→</span></button>
            <button type="button" data-menu-action="exit"><img src="/ui-icons/x.png" alt="">Exit game <span>→</span></button>
          </div>
        </div>
        <div data-menu-screen="profiles" hidden>
          <button type="button" class="menu-back" data-menu-action="home">‹ Main menu</button>
          <h1>Game profiles</h1>
          <div class="menu-actions"><button type="button" class="menu-primary" data-menu-action="new">Create profile <span>→</span></button></div>
          <h2 class="profile-heading">Select profile</h2>
          <div id="profileList" class="menu-world-grid" aria-live="polite"></div>
          <p class="profile-error" role="status" id="profileListStatus"></p>
          ${inGame ? '<div class="menu-backups"><button id="planSave" type="button">Export backup</button><button id="planLoad" type="button">Import backup</button><button id="save" type="button">Export layout</button><button id="saveSimulation" type="button">Export full simulation</button><button id="open" type="button">Import backup</button></div>' : ""}
        </div>
        <div data-menu-screen="new" hidden>
          <button type="button" class="menu-back" data-menu-action="profiles">‹ Game profiles</button>
          <h1>Create profile</h1>
          <form id="profileForm" class="profile-form">
            <div class="profile-fields">
              <label>Profile name<input name="profileName" required maxlength="60" placeholder="My colony"></label>
              <label>Starting city name<input name="cityName" required maxlength="100" value="Neon Bay"></label>
              <label>World seed<span class="profile-seed"><input name="seed" required type="number" min="0" max="999999999" value="1842"><button type="button" data-menu-action="random-seed" title="Random seed">🎲</button></span></label>
              <label>Starting funds<input name="budget" required type="number" min="100000" max="${maxStartingBudget}" step="10000" value="${presetBudget("Standard")}"></label>
              <label>Difficulty<select name="difficulty">${difficulties.map(difficulty => `<option ${difficulty === "Standard" ? "selected" : ""}>${difficulty}</option>`).join("")}</select></label>
              <label>Starting map size<select name="mapSize" disabled>${mapSizes.map(size => `<option value="${size}">${size} × ${size}</option>`).join("")}</select></label>
            </div>
            <h2>World and gameplay mode</h2>
            <div class="menu-world-grid">${worlds
              .map(
                ([name, description, , thumbnail], index) => `
              <label class="menu-world profile-world"><input type="radio" name="world" value="${index}" ${index === 0 ? "checked" : ""}><img alt="" src="/urban-layouts/${thumbnail}.png"><span><strong>${name}</strong><small>${description.split(" · ").at(-1)}</small></span></label>`,
              )
              .join("")}</div>
            <p>Starting funds and city name apply when establishing a new settlement.</p>
            <h2>Difficulty rules</h2>
            <div class="profile-fields profile-intensities">
              <label>Event frequency<select name="frequency">${intensityOptions}</select></label>
              <label>Event severity<select name="severity">${intensityOptions}</select></label>
              <label>Regional milestone grants<select name="support">${intensityOptions}</select></label>
              <label>Buildings aging every 1,000 years<select name="wear">${intensityOptions}</select><small>Low: 1 · Normal: 2 · High: 3</small></label>
            </div>
            <h2>World events</h2>
            <div class="profile-option-grid">${eventGroups.map(([id, label, status]) => `<label class="profile-toggle"><input type="checkbox" name="event-${id}" checked><span><strong>${label}</strong><small>${status}</small></span></label>`).join("")}</div>
            <p>Planned event choices are saved with this profile and will apply when their simulation systems are available.</p>
            <h2>Gameplay options</h2>
            <div class="profile-option-grid">
              <label class="profile-toggle"><input type="checkbox" name="buildingDamage" checked><span><strong>Building damage</strong><small>Rare millennium-scale aging and incident damage</small></span></label>
              <label class="profile-toggle"><input type="checkbox" name="advisor" checked><span><strong>PEXI advisor</strong><small>Show city guidance</small></span></label>
              <label class="profile-toggle"><input type="checkbox" name="criticalPause" checked><span><strong>Pause on critical events</strong><small>Pause when a disaster or serious incident is reported</small></span></label>
              <label class="profile-fields profile-speed">Starting speed<select name="initialSpeed"><option value="0">Paused</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
            </div>
            <p id="profileCreateStatus" class="profile-error" role="status"></p>
            <div class="menu-actions"><button class="menu-primary" type="submit">Create &amp; play <span>→</span></button></div>
          </form>
        </div>
        <div data-menu-screen="settings" hidden>
          <button type="button" class="menu-back" data-menu-action="home">‹ Main menu</button>
          <h1>Settings</h1>
          <div class="menu-settings-tabs" role="tablist" aria-label="Settings categories">
            ${settingsTabs.map((tab) => `<button type="button" role="tab" id="settings-tab-${tab}" aria-controls="settings-panel-${tab}" aria-selected="${tab === "general"}" tabindex="${tab === "general" ? 0 : -1}" data-settings-tab="${tab}">${tab[0].toUpperCase() + tab.slice(1)}</button>`).join("")}
          </div>
          <div class="menu-settings-panel" id="settings-panel-general" role="tabpanel" aria-labelledby="settings-tab-general">
          <h2>Interface theme</h2><p>Choose the appearance of the game interface.</p>
          <div class="menu-theme-grid">${themeOptions
            .map(
              ([id, name]) => `
            <button type="button" class="menu-theme" data-theme-choice="${id}" aria-pressed="false"><span class="menu-theme-preview" data-theme="${id}"><i></i><i></i><i></i></span><strong>${name}</strong><b aria-hidden="true">✓</b></button>`,
            )
            .join("")}</div>
          </div>
          <div class="menu-settings-panel" id="settings-panel-graphic" role="tabpanel" aria-labelledby="settings-tab-graphic" hidden>
            <h2>Render resolution</h2><p>Adjust the resolution of the 3D world. The interface stays sharp at every setting.</p>
            <div class="menu-setting-options" role="radiogroup" aria-label="Render resolution">
              <label><input type="radio" name="render-resolution" value="auto"><span><strong>Automatic</strong><small>Uses half resolution for very wide screens.</small></span></label>
              <label><input type="radio" name="render-resolution" value="full"><span><strong>Full resolution</strong><small>Draw the world at the full viewport resolution.</small></span></label>
              <label><input type="radio" name="render-resolution" value="half"><span><strong>Half resolution</strong><small>Reduce GPU pixel work for a coarser pixel-art look.</small></span></label>
            </div>
          </div>
          <div class="menu-settings-panel" id="settings-panel-sound" role="tabpanel" aria-labelledby="settings-tab-sound" hidden>
            <h2>Game audio</h2><p>Music and sound effects are not available in this version.</p>
          </div>
          <div class="menu-settings-panel" id="settings-panel-gameplay" role="tabpanel" aria-labelledby="settings-tab-gameplay" hidden>
            <p>${activeProfile ? "Gameplay preferences are saved with this profile." : "Saved games have their own gameplay options in Create profile. These preferences apply to independent sessions."}</p>
            <h2>City guidance</h2>
            <label class="menu-setting-toggle"><span><strong>PEXI advisor</strong><small>Expand the advisor's recommendations while managing your city.</small></span><input id="settingsAdvisor" type="checkbox"></label>
            <h2>City simulation</h2>
            <label class="menu-setting-toggle"><span><strong>Building damage</strong><small>A few buildings age every 1,000 city years. Incidents can also damage buildings. Turning this off restores existing buildings to full condition.</small></span><input id="settingsBuildingDamage" type="checkbox"></label>
            <p id="settingsGameplayStatus" class="profile-error" role="status"></p>
          </div>
        </div>
        <div data-menu-screen="credits" hidden>
          <button type="button" class="menu-back" data-menu-action="home">‹ Main menu</button>
          <h1>Credits</h1>
          <div class="menu-credits"><h2>Pexil World</h2><p>PixelCity · City editor and simulation</p><dl><dt>Engine &amp; simulation</dt><dd>Rust, WebAssembly, TypeScript</dd><dt>Rendering</dt><dd>Three.js · WebGL</dd><dt>Interface assets</dt><dd>Space Grotesk · IBM Plex Mono · Lucide</dd></dl><a href="/ui-icons/LICENSE.txt" target="_blank" rel="noopener">Icon license ↗</a></div>
        </div>
        <div data-menu-screen="exit" hidden>
          <button type="button" class="menu-back" data-menu-action="home">‹ Main menu</button>
          <h1>Exit game?</h1>
          <p>${inGame ? "Your current profile will be saved before the session ends." : "End your session."}</p>
          <div class="menu-actions"><button type="button" class="menu-primary" data-menu-action="confirm-exit">Exit game</button><button type="button" data-menu-action="home">Cancel</button></div>
        </div>
        <div data-menu-screen="exited" hidden>
          <h1>Game session ended</h1><p>You can now close this browser tab or return to the main menu.</p>
          <div class="menu-actions"><a class="menu-primary" href="?">Return to main menu <span>→</span></a></div>
        </div>
      </div>
    </div>`;
  document.body.append(dialog);
  dialog.querySelector<HTMLElement>("#menuStartupError")!.textContent =
    startupError;
  if (startupError && inGame) {
    const notice = document.getElementById("notice")!;
    notice.textContent = startupError;
    notice.hidden = false;
  }
  dialog.classList.toggle("menu-session", inGame);
  showSelectedTheme(initializeTheme());
  dialog.addEventListener("click", async (event) => {
    const target = event.target as HTMLElement;
    const settingsTab = target.closest<HTMLButtonElement>(
      "[data-settings-tab]",
    );
    if (settingsTab)
      showSettingsTab(settingsTab.dataset.settingsTab as SettingsTab);
    const theme = target.closest<HTMLButtonElement>("[data-theme-choice]");
    if (theme) {
      const previous = document.documentElement.dataset.theme;
      const selected = applyTheme(theme.dataset.themeChoice!);
      showSelectedTheme(selected);
      if (selected !== previous) applyPreference?.("theme");
    }
    const profileAction = target.closest<HTMLButtonElement>("[data-profile-action]");
    if (profileAction) {
      const profile = profileList.find(item => item.id === profileAction.dataset.targetProfile);
      if (profile) await manageProfile(profile, profileAction.dataset.profileAction!);
      return;
    }
    const selectedProfile =
      target.closest<HTMLButtonElement>("[data-profile-id]");
    if (selectedProfile) {
      const profile = profileList.find(
        (item) => item.id === selectedProfile.dataset.profileId,
      );
      if (profile) await enterProfile(profile);
      return;
    }
    const action =
      target.closest<HTMLButtonElement>("[data-menu-action]")?.dataset
        .menuAction;
    switch (action) {
      case "random-seed": {
        const seed = dialog.querySelector<HTMLInputElement>('[name="seed"]')!;
        seed.value = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000_000);
        break;
      }
      case "home":
      case "profiles":
      case "new":
      case "settings":
      case "credits":
      case "exit":
        show(action);
        break;
      case "resume":
        dialog.close();
        break;
      case "confirm-exit":
        if (!saveBeforeLeave || (await saveBeforeLeave()))
          location.assign("?exit=1");
        break;
    }
  });
  dialog
    .querySelector<HTMLFormElement>("#profileForm")!
    .addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const submit = form.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      )!;
      submit.disabled = true;
      const status = dialog.querySelector<HTMLElement>("#profileCreateStatus")!;
      status.textContent = "";
      try {
        if (saveBeforeLeave && !(await saveBeforeLeave())) return;
        const values = new FormData(form);
        const world = worlds[Number(values.get("world"))];
        if (!world) throw new Error("Select a world.");
        const size = new URLSearchParams(world[2]).get("mode")==="planning" ? 12 : Number(values.get("mapSize"));
        if (!mapSizes.some(side => side === size)) throw Error("Select a supported map size.");
        const query = new URLSearchParams(world[2]);
        query.set("size", String(query.get("mode")==="planning" ? 12 : size));
        if(query.get("mode")==="planning")query.delete("scenario");
        const profile = await createProfile({
          name: String(values.get("profileName")),
          cityName: String(values.get("cityName") ?? "Neon Bay"),
          seed: Number(values.get("seed")),
          budget: Number(values.get("budget") ?? presetBudget("Standard")),
          world: world[0],
          query: `?${query}`,
          rules: profileFormRules(form),
        });
        location.assign(profileUrl(profile));
      } catch (error) {
        status.textContent = String(error);
      } finally {
        submit.disabled = false;
      }
    });
  dialog.querySelector<HTMLInputElement>('#profileForm [name="budget"]')!
    .addEventListener("input", (event) => {
      const field = event.currentTarget as HTMLInputElement;
      (field.form!.elements.namedItem("difficulty") as HTMLSelectElement).value = "Custom";
    });
  dialog.addEventListener("change", async (event) => {
    const input = event.target;
    if (input instanceof HTMLSelectElement || input instanceof HTMLInputElement) {
      const form = input.form;
      if (form?.id === "profileForm") {
        if (input.name === "difficulty") applyDifficulty(form, input.value as Difficulty);
        else if (input.name === "budget" || ruleFields.some(name => name === input.name))
          (form.elements.namedItem("difficulty") as HTMLSelectElement).value = "Custom";
      }
    }
    if (!(input instanceof HTMLInputElement)) return;
    if (input.name === "world" && input.checked) {
      const world = worlds[Number(input.value)];
      if (!world) return;
      const params = new URLSearchParams(world[2]);
      const size = input.form?.elements.namedItem("mapSize") as HTMLSelectElement | null;
      if (size){size.value=params.get("mode")==="planning"?"12":params.get("size")??"12";size.disabled=params.get("mode")==="planning";}
      const founding = params.get("mode") === "planning";
      for (const name of ["cityName", "budget"]) {
        const field = input.form?.elements.namedItem(
          name,
        ) as HTMLInputElement | null;
        if (field) field.disabled = !founding;
      }
    }
    if (input.name === "render-resolution" && input.checked) {
      setRenderResolution(input.value as RenderResolution);
      applyPreference?.("resolution");
    } else if (input.id === "settingsAdvisor") {
      setAdvisorMinimizedPreference(!input.checked);
      applyPreference?.("advisor");
    } else if (input.id === "settingsBuildingDamage") {
      const previous = buildingDamageEnabled();
      const status = dialog.querySelector<HTMLElement>("#settingsGameplayStatus")!;
      status.textContent = "";
      input.disabled = true;
      try {
        if (applyPreference) await applyPreference("building-damage", input.checked);
        else setBuildingDamagePreference(input.checked);
      } catch (error) {
        input.checked = previous;
        status.textContent = String(error);
      } finally {
        input.disabled = false;
      }
    }
  });
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    const target = event.target;
    if (!(target instanceof HTMLButtonElement) || !target.dataset.settingsTab)
      return;
    const current = settingsTabs.indexOf(
      target.dataset.settingsTab as SettingsTab,
    );
    const key = event.key;
    const count = settingsTabs.length;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? count - 1
          : (current + (key === "ArrowRight" ? 1 : count - 1)) % count;
    showSettingsTab(settingsTabs[next], true);
  });
  dialog.addEventListener("cancel", (event) => {
    if (screen === "home" && inGame) return;
    event.preventDefault();
    if (screen !== "exited") show("home");
  });
  dialog.addEventListener("close", () => {
    if (inGame) resumeGame?.();
  });
  if (frontMenu) {
    document.body.classList.add("menu-front");
    dialog.showModal();
    show(exited ? "exited" : "home");
  }
}

export function connectGameMenu(
  pause: () => boolean,
  resume: () => void,
  onPreferenceChanged: (preference: Preference, value?: boolean) => void | Promise<void>,
  beforeLeave: () => Promise<boolean>,
) {
  resumeGame = resume;
  applyPreference = onPreferenceChanged;
  saveBeforeLeave = beforeLeave;
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-open-game-menu]",
  )) {
    button.onclick = () => {
      if (dialog.open || !pause()) return;
      dialog.showModal();
      show("home");
    };
  }
}
