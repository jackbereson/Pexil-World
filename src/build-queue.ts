import type { ManagedCity, Project } from "./management";

const pageSize = 8;
const templates: Partial<Record<Project["work"], string>> = {
  housing: "home-1", employment: "commercial-1", workshop: "industry-1",
  clinic: "clinic", fire: "fire", police: "police", school: "school",
  warehouse: "warehouse", park: "park", power: "solar", waste: "waste",
  research: "research", spaceport: "spaceport", life_support: "life-support",
};
const icons: Partial<Record<Project["work"], string>> = {
  access: "road", urban_access: "road", urban_upgrade: "road", transport: "road",
  corridor: "road", repair: "repair", maintenance: "repair", recovery: "recovery",
  water: "water", utilities: "utilities", bus: "bus",
};

export function projectLabel(p: Project) {
  const work = p.work === "fire" || p.work === "police" ? p.work + " station" : p.work.replaceAll("_", " ");
  return work[0].toUpperCase() + work.slice(1) +
    (p.site === null ? " #" + p.id : " · Plot " + (p.site + 1));
}

export function projectTime(p: Project, tick: number) {
  if (p.status === "complete") return "Done";
  if (p.status === "blocked" || p.reason) return "Blocked";
  if (p.status !== "building" || p.finish === null) return "Queued";
  // A city day lasts 3,600 ticks. Only commissioning confirms completion.
  const minutes = Math.ceil((p.finish - tick) * 1440 / 3600);
  if (minutes <= 0) return "Finishing";
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? Math.floor(hours / 24) + "d " + hours % 24 + "h"
    : hours + ":" + String(minutes % 60).padStart(2, "0");
}

const byId = (id: string) => document.getElementById(id)!;

export class BuildQueue {
  private city?: ManagedCity;
  private projects: Project[] = [];
  private pending = new Set<number>();
  private page = 0;
  private tick = 0;
  private selected?: Project;
  private expires = 0;
  private tiles = byId("queueTiles");

  constructor(private focus: (project?: Project) => void, private notify: (message: string) => void) {
    byId("queuePrev").onclick = () => { this.page--; this.render(); };
    byId("queueNext").onclick = () => { this.page++; this.render(); };
  }

  clear() {
    this.city = undefined;
    this.pending.clear();
    this.page = 0;
    this.expires = 0;
    this.select();
    byId("buildQueue").hidden = true;
  }

  select(project?: Project) {
    this.selected = project;
    this.focus(project);
    this.render();
  }

  update(city: ManagedCity, tick: number) {
    if (city.id !== this.city?.id || tick < this.tick) this.clear();
    if (performance.now() >= this.expires && this.expires) {
      byId("queueNotice").textContent = "";
      this.expires = 0;
    }
    if (city === this.city && tick === this.tick) return;
    this.tick = tick;
    if (city !== this.city) {
      this.city = city;
      const building: Project[] = [], waiting: Project[] = [], done: Project[] = [];
      const completed: Project[] = [];
      const plans = [...city.plans].sort((a, b) => b.directive.priority - a.directive.priority);
      for (const plan of plans) for (const p of plan.projects) {
        if (p.status === "cancelled") continue;
        if (p.status === "complete") {
          done.push(p);
          if (this.pending.has(p.id)) completed.push(p);
        } else if (p.status === "building" && !p.reason) building.push(p);
        else waiting.push(p);
      }
      this.projects = [...building, ...waiting];
      this.pending = new Set(this.projects.map(p => p.id));
      done.sort((a, b) => (b.finish ?? 0) - (a.finish ?? 0));
      this.projects.push(...done.slice(0, pageSize));
      if (completed.length) {
        const message = "✓ " + projectLabel(completed[0]) + " complete" +
          (completed.length > 1 ? " +" + (completed.length - 1) : "");
        byId("queueNotice").textContent = message;
        if (byId("pexiBubble").hidden) this.notify(message);
        this.expires = performance.now() + 6000;
      }
      if (this.selected) {
        this.selected = this.projects.find(p => p.id === this.selected?.id);
        if (!this.selected) this.focus();
      }
      byId("queueCount").textContent = "Build queue · " + this.pending.size;
      byId("buildQueue").hidden = !this.projects.length;
    }
    this.render();
  }

  private render() {
    if (!this.city || !this.projects.length) return;
    const pages = Math.ceil(this.projects.length / pageSize);
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    const start = this.page * pageSize;
    const visible = this.projects.slice(start, start + pageSize);
    for (const id of ["queuePrev", "queuePage", "queueNext"]) byId(id).hidden = pages === 1;
    (byId("queuePrev") as HTMLButtonElement).disabled = this.page === 0;
    (byId("queueNext") as HTMLButtonElement).disabled = this.page === pages - 1;
    byId("queuePage").textContent = (this.page + 1) + "/" + pages;
    while (this.tiles.childElementCount > visible.length) this.tiles.lastElementChild!.remove();
    visible.forEach((p, index) => {
      let tile = this.tiles.children[index] as HTMLButtonElement;
      if (!tile) {
        tile = document.createElement("button");
        tile.type = "button";
        const image = new Image();
        image.alt = "";
        tile.append(image, document.createElement("span"));
        this.tiles.append(tile);
      }
      if (tile.dataset.work !== p.work) {
        tile.dataset.work = p.work;
        const template = templates[p.work];
        (tile.firstChild as HTMLImageElement).src = template
          ? "/build-templates/" + template + ".webp"
          : "/ui-icons/" + (icons[p.work] ?? "construction") + ".png";
      }
      const time = projectTime(p, this.tick);
      tile.dataset.project = String(p.id);
      tile.dataset.status = p.reason ? "blocked" : p.status;
      tile.setAttribute("aria-pressed", String(this.selected?.id === p.id));
      tile.title = projectLabel(p) + " · " + (p.reason || time);
      tile.setAttribute("aria-label", tile.title);
      tile.lastElementChild!.textContent = time;
      const fraction = p.start !== null && p.finish !== null && p.finish > p.start
        ? (this.tick - p.start) / (p.finish - p.start) : 0;
      tile.style.setProperty("--progress", Math.min(99, Math.max(0, fraction * 100)) + "%");
      tile.onclick = () => this.select(p);
    });
    const p = this.selected;
    byId("queueDetail").textContent = p ? projectLabel(p) + " · " + (p.reason || projectTime(p, this.tick)) : "";
    if (!this.expires) byId("queueNotice").textContent = "";
  }
}
