import type { Campaign } from "../campaign";
import { bodies, type Sector } from "./catalog";

export const layers = [
  "Atlas",
  "Territory",
  "Resources",
  "Trade",
  "Military",
  "Exploration",
] as const;
export type GalaxyLayer = (typeof layers)[number];

export const strategic = (layer: GalaxyLayer) =>
  layer === "Military" || layer === "Exploration" || layer === "Territory";

const colors = { human: 0x34dbff, nymari: 0x61fca1, kharuun: 0xff7851 };
export function sectorReport(
  layer: GalaxyLayer,
  sector: Sector,
  campaign: Campaign,
) {
  const local = campaign.cities.filter((city) => {
    const world = campaign.colonies[city.id]?.world ?? "terra";
    return bodies[world].sector === sector.id;
  });
  const intel = campaign.frontier.sectors[sector.id];
  const owner = intel.owner;
  const status =
    intel.state === "unknown"
      ? "Unscouted"
      : (owner
          ? owner[0].toUpperCase() + owner.slice(1) + " control"
          : "Unclaimed") +
        (intel.state === "live" ? " · Live sensors" : " · Last report");
  switch (layer) {
    case "Territory":
    case "Military":
      return {
        color: owner ? colors[owner] : intel.state === "live" ? 0x6c9dc3 : 0,
        text: status,
      };
    case "Exploration":
      return {
        color:
          intel.state === "live"
            ? 0x28efd7
            : intel.state === "memory"
              ? 0x9997ff
              : 0,
        text: status,
      };
    case "Resources": {
      const materials = local.reduce((n, c) => n + c.materials, 0);
      const goods = local.reduce((n, c) => n + c.goods, 0);
      const raw = local.reduce((n, c) => n + c.raw, 0);
      return {
        color: materials + goods + raw ? 0x70ec96 : 0,
        text: local.length
          ? `${materials} materials · ${goods} goods · ${raw} raw`
          : "No settlement inventory",
      };
    }
    case "Trade": {
      const ids = new Set(local.map((city) => city.id));
      const count = campaign.deliveries.filter(
        (d) => !d.delivered && (ids.has(d.from) || ids.has(d.to)),
      ).length;
      return {
        color: count ? 0xffbe52 : 0,
        text: `${count} active deliveries`,
      };
    }
    case "Atlas":
      return { color: 0, text: "Cyan lanes · Gold unlocked links" };
  }
}

export type FleetOrder = {
  command: "campaign_dispatch";
  fleet: number;
  sector: number;
  orders: number;
};

export function fleetControls(
  select: (id: number) => void,
  dispatch: (order: FleetOrder) => void,
) {
  const panel = document.getElementById("fleetPanel")!;
  const summary = document.getElementById("frontierSummary")!;
  const hint = document.getElementById("fleetHint")!;
  const legend = document.getElementById("fleetLegend")!;
  let previous: GalaxyLayer | undefined;
  const rows = ["Scout", "Task force"].map((name) => {
    const row = document.createElement("div");
    const label = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = name;
    const detail = document.createElement("span");
    label.append(title, detail);
    const button = document.createElement("button");
    row.append(label, button);
    document.getElementById("fleetRows")!.append(row);
    return { detail, button };
  });
  const code = (id: number) =>
    id === 0
      ? "Sol"
      : id === 1
        ? "Kharuun"
        : "Sector " + String(id + 1).padStart(2, "0");
  return (
    layer: GalaxyLayer,
    sector: Sector | undefined,
    campaign: Campaign,
  ) => {
    panel.hidden = !strategic(layer);
    if (panel.hidden) return;
    if (previous !== layer) {
      previous = layer;
      const keys =
        layer === "Exploration"
          ? { Live: 0x28efd7, Memory: 0x9997ff, Unknown: 0x8193a5 }
          : {
              Human: colors.human,
              Nymari: colors.nymari,
              Kharuun: colors.kharuun,
            };
      legend.replaceChildren(
        ...Object.entries(keys).map(([name, color]) => {
          const item = document.createElement("span");
          item.style.setProperty(
            "--key",
            "#" + color.toString(16).padStart(6, "0"),
          );
          item.textContent = name;
          return item;
        }),
      );
    }
    const { frontier, tick } = campaign;
    const id = sector?.id;
    const intel = id === undefined ? undefined : frontier.sectors[id];
    summary.textContent =
      (id === undefined ? "Loading…" : code(id)) +
      " · " +
      frontier.held +
      " / 64 held";
    document.getElementById("sectorPrev")!.onclick = () =>
      select(((id ?? 0) + 63) % 64);
    document.getElementById("sectorNext")!.onclick = () =>
      select(((id ?? 0) + 1) % 64);
    rows.forEach(({ button, detail }, i) => {
      const f = frontier.fleets[i];
      const eta = intel?.eta[i];
      detail.textContent = f.arrival
        ? "→ " + code(f.destination) + " · " + (f.arrival - tick) + " ticks"
        : "At " + code(f.station);
      button.disabled = !eta;
      button.textContent = f.arrival
        ? "In flight"
        : f.station === id
          ? "On site"
          : eta
            ? (i === 0 ? "Scout" : intel?.owner ? "Deploy" : "Claim") +
              " · " +
              eta +
              "t"
            : intel?.state === "unknown"
              ? "Scout first"
              : "Unavailable";
      button.onclick = () => {
        if (eta && id !== undefined)
          dispatch({
            command: "campaign_dispatch",
            fleet: i,
            sector: id,
            orders: f.orders,
          });
      };
    });
    const task = frontier.fleets[1];
    const repelled =
      !task.arrival && frontier.sectors[task.station].owner !== "human";
    hint.textContent = repelled
      ? "Claim blocked at " +
        code(task.station) +
        ". Another civilization already controls this sector."
      : !frontier.next_expansion
        ? "Scout first, then claim neutral sectors. Your first order starts the rival expansion clock."
        : "Claims resolve on arrival. Rival check in " +
          (frontier.next_expansion - tick) +
          " ticks.";
  };
}
