export type Location = {
  id: string;
  name: string;
  position: [number, number];
  specialization: string;
  city: string | null;
};
export type RegionalCity = {
  id: string;
  name: string;
  tick: number;
  seed: number;
  size: number;
  residents: number;
  treasury: number;
  committed: number;
  housing: number;
  jobs: number;
  materials: number;
  goods: number;
  raw: number;
  production: number;
  projects: number;
  complete: number;
  funds: number;
};
export type Connection = {
  id: number;
  from: string;
  to: string;
  capacity: number;
  cost: number;
  finish: number;
  complete: boolean;
};
export type Delivery = {
  id: number;
  route: number;
  from: string;
  to: string;
  cargo: string;
  quantity: number;
  payment: number;
  departure: number;
  arrival: number;
  delivered: boolean;
};
export type World =
  "earth_orbit" | "moon" | "mars" | "tide_garden" | "stone_ring";
export type Species = "human" | "nymari" | "kharuun";
export type Colony = {
  world: World;
  species: Species;
  supply: number;
  consumed: number;
  recycled: number;
  recycler_ticks: number;
  operating: boolean;
};
export type SpaceProgram = {
  research_ticks: number;
  lab_staff: number;
  pad_staff: number;
  expenditure: number;
};
export type Mission = {
  id: number;
  city: string;
  plan: number;
  project: number;
  target: World;
  payload: number;
  status: "assembly" | "flight" | "delivered" | "cancelled";
  departure: number | null;
  arrival: number | null;
};
export type Campaign = {
  active: string;
  tick: number;
  locations: Location[];
  cities: RegionalCity[];
  routes: Connection[];
  deliveries: Delivery[];
  capital: number;
  material: number;
  raw: number;
  goods: number;
  escrow: number;
  funds: number;
  initial_funds: number;
  programs: Record<string, SpaceProgram>;
  missions: Mission[];
  surveyed: World[];
  orbital_stock: Partial<Record<World, number>>;
  orbital_support: Partial<Record<World, number>>;
  orbital_raw: Partial<Record<World, number>>;
  payloads: Record<string, "material" | "life_support" | "raw">;
  world_locations: Record<string, World>;
  colonies: Record<string, Colony>;
  licenses: World[];
  diplomatic_funds: number;
};
export type MapScale = "city" | "region" | "planet";

export class RegionalMap {
  private points = new Map<string, [number, number]>();
  constructor(private canvas: HTMLCanvasElement) {}
  pick(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left,
      y = clientY - rect.top;
    return [...this.points]
      .sort(
        (a, b) =>
          Math.hypot(x - a[1][0], y - a[1][1]) -
          Math.hypot(x - b[1][0], y - b[1][1]),
      )
      .find(([, p]) => Math.hypot(x - p[0], y - p[1]) < 90)?.[0];
  }
  draw(campaign: Campaign, selected: string, scale: MapScale) {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = w * ratio;
    this.canvas.height = h * ratio;
    const ctx = this.canvas.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#171e2b";
    ctx.fillRect(0, 0, w, h);
    const side = Math.min(w - 360, h - 220),
      mapWidth = Math.max(180, Math.min(w - 370, side * 1.28)),
      mapHeight = Math.max(180, side);
    const left = Math.max(10, (w - 300 - mapWidth) / 2),
      top = Math.max(108, (h - mapHeight) / 2);
    const planet = scale === "planet";
    const cx = left + mapWidth * (planet ? 0.31 : 0.5),
      cy = top + mapHeight * 0.49,
      radius = Math.min(mapWidth, mapHeight) * (planet ? 0.28 : 0.5);
    const landLeft = planet ? cx - radius : left,
      landTop = planet ? cy - radius : top,
      landWidth = planet ? radius * 2 : mapWidth,
      landHeight = planet ? radius * 2 : mapHeight;
    const point = (u: number, v: number): [number, number] =>
      planet
        ? [cx + (u - 0.5) * radius * 1.6, cy + (v - 0.5) * radius * 1.6]
        : [left + u * mapWidth, top + v * mapHeight];
    ctx.save();
    if (planet) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
    }
    ctx.fillStyle = "#234558";
    ctx.fillRect(landLeft, landTop, landWidth, landHeight);
    // A deterministic regional terrain relief. Locations and shipment lines
    // come directly from the shared Rust campaign.
    const step = 4;
    for (let py = 0; py < landHeight; py += step)
      for (let px = 0; px < landWidth; px += step) {
        const u = px / landWidth,
          v = py / landHeight;
        const coast = 0.89 - 0.15 * Math.sin(v * 9) - 0.05 * Math.cos(v * 21);
        const river = 0.43 + 0.05 * Math.sin(v * 8);
        if (u > coast || Math.abs(u - river) < 0.012) continue;
        const relief =
          0.5 +
          0.24 * Math.sin(u * 15 + v * 6) * Math.cos(v * 12) +
          0.15 * Math.sin(v * 23 - u * 8);
        const r = Math.round(102 + relief * 58),
          g = Math.round(114 + relief * 34),
          b = Math.round(82 + relief * 30);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(landLeft + px, landTop + py, step + 1, step + 1);
      }
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "#e4bf8360";
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      for (let x = 0; x <= 100; x++) {
        const u = x / 100,
          v =
            0.11 +
            i * 0.096 +
            0.022 * Math.sin(u * 13 + i * 0.7) +
            0.014 * Math.cos(u * 24);
        const [px, py] = [landLeft + u * landWidth, landTop + v * landHeight];
        if (x === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
    const worldPoints = new Map<World, [number, number]>();
    if (planet) {
      const orbitRadius = radius * 1.24;
      ctx.strokeStyle = "#a8c5d753";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        orbitRadius,
        orbitRadius * 0.76,
        -0.32,
        0,
        2 * Math.PI,
      );
      ctx.stroke();
      const bodies: {
        world: World;
        x: number;
        y: number;
        radius: number;
        color: string;
        name: string;
      }[] = [
        {
          world: "earth_orbit",
          x: cx - radius * 0.74,
          y: cy - radius * 0.94,
          radius: 7,
          color: "#78efda",
          name: "Earth orbit",
        },
        {
          world: "moon",
          x: left + mapWidth * 0.56,
          y: top + mapHeight * 0.19,
          radius: radius * 0.19,
          color: "#b8b9b4",
          name: "Moon",
        },
        {
          world: "mars",
          x: left + mapWidth * 0.86,
          y: top + mapHeight * 0.29,
          radius: radius * 0.25,
          color: "#bd7359",
          name: "Mars",
        },
        {
          world: "tide_garden",
          x: left + mapWidth * 0.83,
          y: top + mapHeight * 0.72,
          radius: radius * 0.28,
          color: "#50a59c",
          name: "Tide Garden",
        },
        {
          world: "stone_ring",
          x: left + mapWidth * 0.54,
          y: top + mapHeight * 0.86,
          radius: radius * 0.23,
          color: "#b99969",
          name: "Stone Ring",
        },
      ];
      for (const body of bodies) {
        const { world, x, y, radius: r } = body;
        worldPoints.set(world, [x, y]);
        const surveyed = campaign.surveyed.includes(world);
        if (world === "stone_ring") {
          ctx.strokeStyle = "#b4a38c";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(x, y, r * 1.6, r * 0.56, -0.28, 0, Math.PI * 2);
          ctx.stroke();
        }
        const gradient = ctx.createRadialGradient(
          x - r * 0.25,
          y - r * 0.35,
          0,
          x,
          y,
          r,
        );
        gradient.addColorStop(0, body.color);
        gradient.addColorStop(1, "#283343");
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.lineWidth = surveyed ? 2 : 1;
        ctx.strokeStyle = surveyed ? "#75deca" : "#7d8b98";
        ctx.stroke();
        if (
          !campaign.locations.some(
            (l) => campaign.world_locations[l.id] === world,
          )
        ) {
          ctx.font = "600 12px system-ui";
          ctx.fillStyle = "#f9e7cc";
          ctx.textAlign = "center";
          ctx.fillText(body.name, x, y + r + 18);
          if (!surveyed) {
            ctx.font = "11px monospace";
            ctx.fillStyle = "#aebdc9";
            ctx.fillText("Survey available", x, y + r + 33);
          }
        }
      }
      ctx.font = "700 14px system-ui";
      ctx.fillStyle = "#ecddc5";
      ctx.textAlign = "center";
      ctx.fillText("Terra", cx, cy - radius - 12);
    }
    if (planet) {
      ctx.strokeStyle = "#83aec9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.points = new Map(
      campaign.locations
        .filter((l) => planet || !campaign.world_locations[l.id])
        .map((location) => [
          location.id,
          worldPoints.get(campaign.world_locations[location.id]) ??
            point(...location.position),
        ]),
    );
    const cityPoint = (id: string) =>
      this.points.get(campaign.locations.find((l) => l.city === id)?.id ?? "");
    for (const route of campaign.routes) {
      const a = cityPoint(route.from),
        b = cityPoint(route.to);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.lineWidth = route.complete ? 5 : 3;
      ctx.strokeStyle = route.complete ? "#fac27b" : "#70ecdd";
      ctx.setLineDash(route.complete ? [] : [8, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const delivery of campaign.deliveries.filter((d) => !d.delivered)) {
      const a = cityPoint(delivery.from),
        b = cityPoint(delivery.to);
      if (!a || !b) continue;
      const t = Math.max(
        0,
        Math.min(
          1,
          (campaign.tick - delivery.departure) /
            (delivery.arrival - delivery.departure),
        ),
      );
      const x = a[0] + (b[0] - a[0]) * t,
        y = a[1] + (b[1] - a[1]) * t;
      ctx.fillStyle = "#65f9e4";
      ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.strokeStyle = "#122c35";
      ctx.strokeRect(x - 6, y - 6, 12, 12);
    }
    if (planet)
      for (const mission of campaign.missions.filter(
        (m) => m.status === "flight",
      )) {
        const from = cityPoint(mission.city),
          to = worldPoints.get(mission.target);
        if (
          !from ||
          !to ||
          mission.departure === null ||
          mission.arrival === null
        )
          continue;
        ctx.strokeStyle = "#6df6dc80";
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(...from);
        ctx.lineTo(...to);
        ctx.stroke();
        ctx.setLineDash([]);
        const t = Math.max(
          0,
          Math.min(
            1,
            (campaign.tick - mission.departure) /
              (mission.arrival - mission.departure),
          ),
        );
        const x = from[0] + (to[0] - from[0]) * t,
          y = from[1] + (to[1] - from[1]) * t;
        ctx.fillStyle = "#64f5df";
        ctx.fillRect(x - 5, y - 5, 10, 10);
      }
    for (const location of campaign.locations) {
      const p = this.points.get(location.id);
      if (!p) continue;
      const [x, y] = p;
      const active = location.city === campaign.active;
      ctx.beginPath();
      ctx.arc(x, y, selected === location.id ? 15 : 10, 0, Math.PI * 2);
      ctx.fillStyle = location.city ? "#193c48" : "#6e7756";
      ctx.fill();
      ctx.lineWidth = selected === location.id ? 3 : 2;
      ctx.strokeStyle =
        active || selected === location.id ? "#6af8e6" : "#fae3bd";
      ctx.stroke();
      ctx.font = "600 13px system-ui";
      const title = location.name;
      const tw = ctx.measureText(title).width + 22;
      ctx.fillStyle = "#201f29e8";
      ctx.fillRect(x - tw / 2, y + 19, tw, 28);
      ctx.strokeStyle = selected === location.id ? "#64efdc" : "#77776c";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - tw / 2, y + 19, tw, 28);
      ctx.fillStyle = "#fff2dc";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(title, x, y + 33);
      if (location.city) {
        const city = campaign.cities.find((c) => c.id === location.city)!;
        ctx.font = "11px monospace";
        ctx.fillStyle = "#f9deb4";
        ctx.fillText(`${city.residents.toLocaleString()} residents`, x, y + 57);
      }
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f2d8b2";
    ctx.font = "700 19px system-ui";
    ctx.fillText(
      planet ? "PLANETARY & INTERSTELLAR SURVEY" : "NEON BAY REGION",
      left,
      top - 18,
    );
    ctx.font = "12px monospace";
    ctx.fillStyle = "#b4c3cb";
    ctx.fillText(
      "◆ Settlement   ━ Regional corridor   ■ Cargo in transit",
      left,
      top + mapHeight + 30,
    );
  }
}
