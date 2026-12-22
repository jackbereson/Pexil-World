import { maxStartingBudget, normalizeRules, presetBudget, type ProfileRules } from "./profile-rules";

export const worlds = [
  [
    "New city",
    "12 × 12 · Empty settlement",
    "?mode=planning&size=12",
    "classic_grid",
  ],
  [
    "Neon Bay",
    "12 × 12 · River valley preference",
    "?mode=planning&map=organic&size=32",
    "organic",
  ],
  [
    "Canal Basin",
    "12 × 12 · Waterway preference",
    "?mode=planning&map=canals&size=32",
    "canal_city",
  ],
  [
    "Archipelago",
    "12 × 12 · Island preference",
    "?mode=planning&map=archipelago&size=32",
    "archipelago",
  ],
  [
    "Terrace Hills",
    "12 × 12 · Hillside preference",
    "?mode=planning&map=hillside&size=32",
    "hillside_terraces",
  ],
  [
    "Canyon",
    "12 × 12 · Canyon preference",
    "?mode=planning&map=canyon&size=32",
    "canyon",
  ],
  [
    "Crater Basin",
    "12 × 12 · Crater preference",
    "?mode=planning&map=crater&size=32",
    "crater_habitat",
  ],
  [
    "Demo city",
    "12 × 12 · Waterfront preference",
    "?mode=planning&scenario=city&size=12",
    "waterfront",
  ],
  ["Sandbox", "12 × 12 · Free editor", "?mode=sandbox", "hybrid"],
] as const;

export type Profile = {
  id: string;
  name: string;
  world: string;
  query: string;
  cityName: string;
  seed: number;
  budget: number;
  revision: number;
  updatedAt: number;
  rules?: ProfileRules;
  summary?: ProfileSummary;
};
export type ProfileSummary = {
  city: string;
  residents: number;
  treasury?: number;
  stage?: string;
  tick: number;
  thumbnail?: string;
};
export type ProfileSession = { profile: Profile; project?: string };
export let activeProfile: ProfileSession | undefined;
let database: Promise<IDBDatabase> | undefined;

function db() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("pexil-world-profiles", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("profiles", { keyPath: "id" });
      request.result.createObjectStore("projects", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Close other game tabs and reopen the profiles menu."));
  }));
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function committed(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Profile transaction aborted"));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Profile transaction failed"));
  });
}

export async function listProfiles(): Promise<Profile[]> {
  const store = (await db()).transaction("profiles").objectStore("profiles");
  const profiles = (await result(store.getAll())) as Profile[];
  return profiles.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function createProfile(
  values: Pick<
    Profile,
    "name" | "world" | "query" | "cityName" | "seed" | "budget" | "rules"
  >,
) {
  const name = values.name.trim();
  const cityName = values.cityName.trim();
  if (
    !name ||
    name.length > 60 ||
    !cityName ||
    cityName.length > 100 ||
    !Number.isInteger(values.seed) ||
    values.seed < 0 ||
    values.seed > 999999999 ||
    !Number.isInteger(values.budget) ||
    values.budget < 100000 ||
    values.budget > maxStartingBudget
  )
    throw new Error("Enter valid profile settings.");
  const profile: Profile = {
    ...values,
    name,
    cityName,
    rules: normalizeRules(values.rules),
    id: crypto.randomUUID(),
    revision: 0,
    updatedAt: Date.now(),
  };
  const transaction = (await db()).transaction("profiles", "readwrite");
  const done = committed(transaction);
  transaction.objectStore("profiles").add(profile);
  await done;
  return profile;
}

export function profileUrl(profile: Profile) {
  const params = new URLSearchParams(profile.query);
  params.set("profile", profile.id);
  return `?${params}`;
}

export async function readProfile(id: string) {
  const transaction = (await db()).transaction(["profiles", "projects"]);
  const [profile, stored] = await Promise.all([
    result(transaction.objectStore("profiles").get(id)) as Promise<
      Profile | undefined
    >,
    result(transaction.objectStore("projects").get(id)) as Promise<
      { project: string } | undefined
    >,
  ]);
  if (!profile || profile.id !== id)
    throw new Error("This profile could not be found.");
  if (
    !Number.isInteger(profile.revision) ||
    profile.revision < 0 ||
    typeof profile.query !== "string" ||
    typeof profile.name !== "string" ||
    (profile.revision > 0 && typeof stored?.project !== "string") ||
    (stored && typeof stored.project !== "string")
  )
    throw new Error("The saved profile is incomplete or invalid.");
  return { profile, project: stored?.project };
}

export async function openProfile(id: string) {
  activeProfile = await readProfile(id);
  const { profile } = activeProfile;
  if (!profile.rules) {
    // Preserve the previous browser-wide gameplay preferences on first migration.
    const rules = normalizeRules();
    try {
      rules.buildingDamage = localStorage.getItem("pexil-building-damage") !== "false";
      rules.advisor = localStorage.getItem("pexi-minimized") !== "true";
    } catch { /* Defaults are safe when storage is unavailable. */ }
    profile.rules = rules;
  } else profile.rules = normalizeRules(profile.rules);
  history.replaceState(null, "", profileUrl(profile));
  return activeProfile;
}

export async function adoptSession(params: URLSearchParams) {
  const query = new URLSearchParams(params);
  query.delete("profile");
  const match = [...worlds]
    .sort((a, b) => b[2].length - a[2].length)
    .find(([, , href]) => {
      const expected = new URLSearchParams(href);
      return [...expected].every(([key, value]) => query.get(key) === value);
    });
  const world =
    match?.[0] ??
    (query.get("mode") === "planning" ||
    (!query.has("mode") && !query.has("size"))
      ? "New city"
      : "Sandbox");
  const profile = await createProfile({
    name: world,
    world,
    query: `?${query}`,
    cityName: "Neon Bay",
    seed: 1842,
    budget: presetBudget("Standard"),
  });
  return openProfile(profile.id);
}

/** A profile's metadata and complete project are committed together. */
export async function storeProfileProject(project: string, summary?: ProfileSummary, rules?: ProfileRules, mapSize?: number) {
  if (!activeProfile) return;
  const session = activeProfile;
  const transaction = (await db()).transaction(
    ["profiles", "projects"],
    "readwrite",
  );
  const done = committed(transaction);
  const profiles = transaction.objectStore("profiles");
  const request = profiles.get(session.profile.id);
  let conflict = false;
  let updated: Profile | undefined;
  request.onsuccess = () => {
    const current = request.result as Profile | undefined;
    if (!current || current.revision !== session.profile.revision) {
      conflict = true;
      transaction.abort();
      return;
    }
    updated = {
      ...current,
      query: mapSize ? (()=>{const params=new URLSearchParams(current.query);params.set("size",String(mapSize));return "?"+params.toString();})() : current.query,
      revision: current.revision + 1,
      updatedAt: Date.now(),
      rules: normalizeRules(rules ?? session.profile.rules),
      summary: summary ? { ...summary, thumbnail: summary.thumbnail ?? current.summary?.thumbnail } : current.summary,
    };
    profiles.put(updated);
    transaction.objectStore("projects").put({ id: updated.id, project });
  };
  try {
    await done;
  } catch (error) {
    if (conflict)
      throw new Error(
        "This profile was saved in another tab. Reopen it before making further changes.",
      );
    throw error;
  }
  session.profile = { ...updated!, rules: session.profile.rules ?? updated!.rules };
  session.project = undefined;
}

export async function renameProfile(id: string, name: string) {
  name = name.trim();
  if (!name || name.length > 60) throw Error("Enter a profile name of 1–60 characters.");
  const transaction = (await db()).transaction("profiles", "readwrite");
  const done = committed(transaction);
  const store = transaction.objectStore("profiles");
  const current = await result(store.get(id)) as Profile | undefined;
  if (current) store.put({ ...current, name });
  await done;
  if (!current) throw Error("Profile no longer exists.");
  if (activeProfile?.profile.id === id) activeProfile.profile.name = name;
}

export async function duplicateProfile(id: string) {
  const transaction = (await db()).transaction(["profiles", "projects"], "readwrite");
  const done = committed(transaction);
  const profiles = transaction.objectStore("profiles");
  const projects = transaction.objectStore("projects");
  const [source, snapshot] = await Promise.all([
    result(profiles.get(id)) as Promise<Profile | undefined>,
    result(projects.get(id)) as Promise<{ project: string } | undefined>,
  ]);
  if (!source || (source.revision > 0 && typeof snapshot?.project !== "string")) {
    await done;
    throw Error("Cannot duplicate an incomplete profile.");
  }
  const copy: Profile = {
    ...source,
    id: crypto.randomUUID(),
    name: `${source.name.slice(0, 53)} (copy)`,
    revision: snapshot ? 1 : 0,
    rules: normalizeRules(source.rules),
  };
  profiles.add(copy);
  if (snapshot) projects.add({ id: copy.id, project: snapshot.project });
  await done;
  return copy;
}

export async function deleteProfile(id: string, revision: number) {
  if (activeProfile?.profile.id === id) throw Error("Exit the active profile before deleting it.");
  const transaction = (await db()).transaction(["profiles", "projects"], "readwrite");
  const done = committed(transaction);
  const profiles = transaction.objectStore("profiles");
  const current = await result(profiles.get(id)) as Profile | undefined;
  if (current?.revision === revision) {
    profiles.delete(id);
    transaction.objectStore("projects").delete(id);
  }
  await done;
  if (current?.revision !== revision) throw Error("Profile changed. Refresh and try again.");
}
