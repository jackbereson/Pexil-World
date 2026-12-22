import {
  layout,
  deckRenderer,
  project,
  type Bay,
  type Deck,
  type Layout,
  type Point,
} from "./deck-art";
import "./station-deck.css";
import type { StationFocus } from "./catalog";

export function stationDeck(
  command: <R>(message: object) => Promise<R>,
  paused: () => boolean,
  changed: () => void,
  locationChanged: () => void,
  returned: (focus: StationFocus) => void,
) {
  const panel = document.createElement("dialog");
  panel.id = "stationDeck";
  panel.innerHTML = `<canvas aria-label="Orbital construction deck"></canvas>
 <div class="deckHeader"><button id="leaveDeck">‹ Orbit</button><select id="deckLevel" aria-label="Station deck"><option value="0">Deck 01</option></select><button id="deckAdd">Add deck</button><span id="deckStats"></span>
 <button id="watchCrew" hidden>Shift</button><select id="deckArea" aria-label="Focus station area"><option>All modules</option><option>Command core</option><option>Habitat ring</option><option>Cargo terminal</option></select><button id="centerDeck">Fit</button><button id="deckOverview" aria-expanded="false">Overview</button><button id="deckLogistics" aria-expanded="false">Logistics</button><button id="deckSafety" aria-expanded="false">Safety</button></div>
 <aside id="deckOverviewPanel" class="panel" hidden><h2>Station overview</h2><div id="deckOverviewMetrics"></div><h3>Assembly queue</h3><div id="deckQueue"></div></aside>
 <aside id="deckLogisticsPanel" class="panel" hidden>
 <h2>Station operations</h2><div id="deckAccounts" role="status"></div>
 <section class="stationQueue"><div id="deckBerths"></div><div id="deckShips" role="status"></div></section>
 <div class="stationOrder"><label>Capital transfer <input id="deckFundAmount" type="number" min="1" max="1000000000000" step="1" value="50000" required></label><button id="deckFund">Fund account</button></div>
 <h3>Supply deliveries</h3><div id="deckSource"></div>
 <div class="stationOrder"><label>Cargo <select id="deckCargo"><option value="material">Materials</option><option value="support">Life-support supplies</option></select></label><label>Quantity <input id="deckQuantity" type="number" min="1" max="100" value="48" required></label></div>
 <div class="stationOrder"><button id="deckCharter">Charter flight</button><button id="deckCollect">Collect orbital stock</button></div>
 <h3>Staffing</h3><div class="stationOrder"><label>Crew target <input id="deckCrewTarget" type="number" min="0" max="64" value="12" required></label><button id="deckApplyCrew">Assess staffing</button></div>
 <h3>Research contracts</h3><div id="deckResearchInfo"></div><div class="stationOrder"><label>Data units <input id="deckDataQuantity" type="number" min="1" max="100" value="1" required></label><button id="deckExportData">Assess sale</button></div>
 </aside>
 <aside id="deckSafetyPanel" class="panel" hidden><h2>Pressure control</h2><p id="deckPressureStatus" role="status"></p><div id="deckZones"></div><div class="stationOrder"><button id="deckDrill">Emergency drill</button><button id="deckIsolate">Isolate deck</button><button id="deckRepair">Repair seal</button><button id="deckReopen">Reopen deck</button></div><p>Bulkheads isolate each deck. Reopen a repaired deck only after pressure reaches 90 kPa.</p></aside>
 <footer><div id="deckHint" role="status"></div><div id="deckTools">
 <button id="deckLaunch" class="primary"></button>
 <label>Facility <select id="deckRooms"></select></label>
 <button id="deckConnect" hidden>Connect 30 sectors · $18,000 · 90 mat</button><button id="deckRemove">Remove</button>
 <label>Extend <select id="deckHulls"></select></label><button id="deckDistrictToggle" aria-expanded="false">District plan</button></div>
 <div id="deckDistrict" hidden><label>Area <select id="deckDistrictArea"><option>Entire station</option><option>Core and research</option><option>Habitat ring</option><option>Cargo terminal</option></select></label><label>Facilities <input id="deckCount" type="number" min="1" max="32" value="4" required></label><button id="deckBatch">Assess district</button></div>
 <section id="deckReview" hidden aria-label="Station construction review"><h3 id="deckReviewTitle">Review construction</h3><p id="deckQuote"></p><div class="deckReviewActions"><button id="deckLocate" hidden>Locate</button><button id="deckCancel">Cancel</button><button id="deckApprove" class="primary">Approve</button></div></section></footer>`;
  document.body.append(panel);
  const bar = document.getElementById("planningBar")!;
  const barHome = document.createComment("Planning HUD");
  bar.before(barHome);
  const region = document.getElementById("regionTool")!;
  region.addEventListener(
    "click",
    (event) => {
      if (!panel.open) return;
      event.stopImmediatePropagation();
      panel.close();
    },
    true,
  );

  const get = (id: string) => panel.querySelector<HTMLElement>("#" + id)!;
  const canvas = panel.querySelector("canvas")!;
  let display: ReturnType<typeof deckRenderer> | undefined;
  const rooms = get("deckRooms") as HTMLSelectElement,
    hulls = get("deckHulls") as HTMLSelectElement;
  let d: Deck | undefined,
    plan: Layout,
    zoom = 1,
    x = 0,
    y = 0,
    hover: Bay | undefined,
    remove = false,
    waiting = false,
    epoch = 0;
  let drag: Point | undefined,
    moved = false,
    notice = "",
    expires = 0;
  let focus = -1;
  let trackedCrew: number | undefined;
  let desiredDeck = 0;
  let entryFocus: StationFocus | undefined;
  let overviewZoom = 0.05;
  let overviewX = 0, overviewY = 0;
  let returnFocus: StationFocus | undefined;
  type Assessment = {
    revision: number;
    payer: string;
    payerName: string;
    cost: number;
    materials: number;
    duration: number;
    affordable: boolean;
    availableCash: number;
    availableMaterials: number;
    description?: string;
    placements: Pick<Deck["rooms"][number], "hull" | "side" | "row" | "kind">[];
    forecast: Pick<
      Deck,
      "beds" | "air" | "water" | "power" | "free" | "capacity" | "limiting"
    >;
  };
  let review: { action: object; quote: Assessment } | undefined;
  const district = get("deckDistrict");
  get("deckDistrictToggle").onclick = () => {
    district.hidden = !district.hidden;
    get("deckDistrictToggle").setAttribute(
      "aria-expanded",
      String(!district.hidden),
    );
  };
  get("deckBatch").onclick = () => {
    const countField = get("deckCount") as HTMLInputElement;
    if (!countField.reportValidity()) return;
    void request({
      type: "batch_install",
      district: (get("deckDistrictArea") as HTMLSelectElement).selectedIndex,
      count: countField.valueAsNumber,
      kind: rooms.selectedIndex,
    });
  };

  function cancelReview() {
    review = undefined;
    get("deckReview").hidden = true;
    get("deckTools").hidden = false;
  }
  get("deckLocate").onclick = () => {
    const sites = review?.quote.placements ?? [];
    const points = sites.flatMap((site) => {
      const part = plan.hulls[site.hull];
      if (!part) return [];
      const [a, b, w, h] = part.rect(
        part.bayOffset(site.side),
        site.row,
        2,
        d!.catalog[site.kind][2],
      );
      return [
        project(a, b),
        project(a + w, b),
        project(a, b + h),
        project(a + w, b + h),
      ];
    });
    if (!points.length) return;
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    zoom = Math.min(
      2.3,
      (innerWidth - 80) / (maxX - minX + 220),
      (innerHeight - 260) / (maxY - minY + 160),
    );
    x = innerWidth / 2 - ((minX + maxX) * zoom) / 2;
    y = innerHeight / 2 - 65 - ((minY + maxY) * zoom) / 2;
    hover = undefined;
  };
  get("deckCancel").onclick = cancelReview;
  get("deckApprove").onclick = () => {
    if (review) void request(review.action, review.quote);
  };

  function togglePanel(button: string, panelId: string) {
    const target = get(panelId);
    const show = target.hidden;
    for (const [control, id] of [
      ["deckOverview", "deckOverviewPanel"],
      ["deckLogistics", "deckLogisticsPanel"],
      ["deckSafety", "deckSafetyPanel"],
    ]) {
      get(id).hidden = id !== panelId || !show;
      get(control).setAttribute(
        "aria-expanded",
        String(control === button && show),
      );
    }
    lastHud = "";
  }
  get("deckOverview").onclick = () =>
    togglePanel("deckOverview", "deckOverviewPanel");
  get("deckLogistics").onclick = () =>
    togglePanel("deckLogistics", "deckLogisticsPanel");
  get("deckSafety").onclick = () =>
    togglePanel("deckSafety", "deckSafetyPanel");
  for (const [id, order] of [
    ["deckDrill", "drill"],
    ["deckIsolate", "isolate"],
    ["deckRepair", "repair"],
    ["deckReopen", "reopen"],
  ]) {
    get(id).onclick = () => void request({ type: "safety", order });
  }
  get("deckFund").onclick = () => {
    const field = get("deckFundAmount") as HTMLInputElement;
    if (field.reportValidity())
      void request({
        type: "operate",
        order: { type: "fund", amount: field.valueAsNumber },
      });
  };
  function cargoOrder(type: "charter" | "collect") {
    const field = get("deckQuantity") as HTMLInputElement;
    if (field.reportValidity())
      void request({
        type: "operate",
        order: {
          type,
          cargo: (get("deckCargo") as HTMLSelectElement).value,
          quantity: field.valueAsNumber,
        },
      });
  }
  get("deckCharter").onclick = () => cargoOrder("charter");
  get("deckCollect").onclick = () => cargoOrder("collect");
  get("deckApplyCrew").onclick = () => {
    const field = get("deckCrewTarget") as HTMLInputElement;
    if (field.reportValidity())
      void request({
        type: "operate",
        order: { type: "set_crew_target", target: field.valueAsNumber },
      });
  };
  get("deckExportData").onclick = () => {
    const field = get("deckDataQuantity") as HTMLInputElement;
    if (field.reportValidity())
      void request({
        type: "operate",
        order: { type: "export_data", quantity: field.valueAsNumber },
      });
  };
  get("deckCargo").onchange = () => {
    lastHud = "";
  };
  const watch = get("watchCrew");
  watch.onclick = () => {
    if (!d) return;
    focus = focus + 1 >= d.crew.length ? -1 : focus + 1;
    trackedCrew = d.crew[focus]?.id;
    hover = undefined;
  };
  let received = 0;
  let last = 0,
    timer = 0,
    frame = 0;
  const ports = ["A", "B", "C", "D"].map((name, arm) => {
    const button = document.createElement("button");
    button.className = "deckPort";
    button.textContent = "+ " + name;
    button.onclick = () => {
      void request({ type: "extend", arm, kind: hulls.selectedIndex });
    };
    panel.append(button);
    return button;
  });
  const level = get("deckLevel") as HTMLSelectElement;
  function switchDeck(index: number) {
    if (!d || index < 0 || index >= d.deckCount || index === desiredDeck)
      return;
    cancelReview();
    desiredDeck = index;
    focus = -1;
    trackedCrew = undefined;
    hover = undefined;
    void request();
  }
  level.onchange = () => switchDeck(Number(level.value));
  get("deckAdd").onclick = () => void request({ type: "add_deck" });
  const lifts = [-1, 1].map((direction) => {
    const button = document.createElement("button");
    button.className = "deckLift";
    button.textContent = direction < 0 ? "Lift down" : "Lift up";
    button.onclick = () => switchDeck((d?.deckIndex ?? 0) + direction);
    panel.append(button);
    return { direction, button };
  });
  const area = get("deckArea") as HTMLSelectElement;
  area.onchange = () => fit();
  get("deckConnect").onclick = () => void request({ type: "connect" });
  function fit() {
    if (!d) return;
    const points = plan.ports.map((p) => project(...p));
    for (const {
      area: [a, b, w, h],
    } of plan.hulls) {
      for (const u of [a, a + w])
        for (const v of [b, b + h]) points.push(project(u, v));
    }
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    zoom = Math.min(
      (innerWidth - 100) / (Math.max(...xs) - Math.min(...xs) + 180),
      (innerHeight - 200) / (Math.max(...ys) - Math.min(...ys) + 100),
    );
    zoom = Math.max(0.045, zoom);
    overviewZoom = zoom;
    x = innerWidth / 2 - ((Math.min(...xs) + Math.max(...xs)) * zoom) / 2;
    y = innerHeight / 2 - 18 - ((Math.min(...ys) + Math.max(...ys)) * zoom) / 2;
    overviewX = x; overviewY = y;
    returnFocus = undefined;
    if (area.selectedIndex > 0 && d.expanded) {
      const zone = area.selectedIndex;
      const center = project(0, [0, 0, -140, 40][zone]);
      const width = [0, 1400, 5400, 2200][zone];
      zoom = Math.max(
        0.09,
        Math.min(
          (innerWidth - 50) / width,
          (innerHeight - 205) / (width * 0.5),
        ),
      );
      x = innerWidth / 2 - center[0] * zoom;
      y = innerHeight / 2 - 23 - center[1] * zoom;
    }
    hover = undefined;
    panel.dataset.zoom = zoom.toFixed(5);
  }
  function status(message: string) {
    notice = message;
    expires = performance.now() + 2700;
  }
  let lastHud = "";
  function render(now: number) {
    if (!panel.open) return;
    frame = requestAnimationFrame(render);
    if (!d || now - last < 15) return;
    last = now;
    const elapsed = paused() ? 0 : Math.min(350, now - received);
    display!.draw(
      d,
      plan,
      hover,
      rooms.selectedIndex,
      remove,
      d.tick * 100 + elapsed,
      focus,
      x,
      y,
      zoom,
      d.revision ? review?.quote.placements : undefined,
    );
    // Camera and crew animation run independently of the text and controls.
    const hud = [
      d.revision,
      d.tick,
      d.cash,
      d.materials,
      d.operations.sourceMaterials,
      d.operations.sourceSupplies,
      d.operations.sourceFunding,
      d.operations.orbitalMaterials,
      d.operations.orbitalSupplies,
      focus,
      x,
      y,
      zoom,
      paused(),
      rooms.selectedIndex,
      remove,
      hover?.room,
      now < expires ? notice : "",
    ].join("/");
    if (hud === lastHud) return;
    lastHud = hud;
    panel.dataset.zoom = zoom.toFixed(5);
    panel.dataset.focus = `${((innerWidth/2-x)/zoom/32 + (innerHeight/2-y)/zoom/16).toFixed(3)},${((innerHeight/2-y)/zoom/16 - (innerWidth/2-x)/zoom/32).toFixed(3)}`;
    watch.hidden = !d.crew.length;
    const member = d.crew[focus];
    watch.textContent = member
      ? "Crew " + (focus + 1) + " / " + d.crew.length
      : "Shift";
    const pending = Math.max(
      0,
      ...d.hulls.map((h) => h.ready - d!.tick),
      ...d.rooms.map((r) => r.ready - d!.tick),
    );
    lifts.forEach(({ button, direction }, i) => {
      const [u, v] = project(4, 4);
      button.style.left = x + u * zoom + (i === 0 ? -35 : 35) + "px";
      button.style.top = y + v * zoom - 12 + "px";
      button.hidden =
        d!.deckIndex + direction < 0 ||
        d!.deckIndex + direction >= d!.deckCount;
    });
    ports.forEach((button, arm) => {
      const [u, v] = project(...plan.ports[arm]);
      button.style.left = x + u * zoom + "px";
      button.style.top = y + v * zoom + "px";
      button.hidden =
        !d!.revision || d!.hulls.length >= (d!.expanded ? 62 : 32);
      button.disabled =
        !d!.safety.current.safe ||
        d!.hulls.some((h) => h.arm === arm && h.ready > d!.tick);
    });
    get("deckStats").textContent =
      (d.revision ? "" : "Preview / ") +
      `${d.hulls.length} modules | ${d.crew.length} crew | ${d.free} open tiles` +
      (d.deckCount > 1 ? ` | ${d.stationCrew} station crew` : "") +
      (d.safety.current.safe && !d.safety.current.leak
        ? ""
        : ` | ${d.safety.current.isolated ? "ISOLATED" : "PRESSURE LOSS"} ${d.safety.current.pressure} kPa`);
    const ops = d.operations;
    const logisticsReady = !!d.revision && d.hulls[0].ready <= d.tick;
    get("deckLogistics").hidden = !logisticsReady;
    const zone = d.safety.current;
    rooms.disabled = !zone.safe;
    hulls.disabled = !zone.safe;
    (get("deckRemove") as HTMLButtonElement).disabled = !zone.safe;
    (get("deckDistrictToggle") as HTMLButtonElement).disabled = !zone.safe;
    get("deckSafety").hidden = !logisticsReady;
    panel.dataset.pressure = String(zone.pressure);
    panel.dataset.isolated = String(zone.isolated);
    if (!get("deckSafetyPanel").hidden) {
      get("deckPressureStatus").textContent =
        zone.repairTicks !== null
          ? `Repair in progress: ${Math.ceil(zone.repairTicks / 10)}s`
          : zone.leak
            ? "Pressure leak detected"
            : zone.isolated
              ? zone.canReopen
                ? "Pressure test passed. Ready to reopen."
                : "Waiting for repressurization"
              : "Pressure stable.";
      get("deckZones").replaceChildren(
        ...d.safety.zones.map((z) => {
          const row = document.createElement("div");
          row.className = "stationMetric";
          const label = document.createElement("span"),
            value = document.createElement("b");
          label.textContent = `Deck ${String(z.deck + 1).padStart(2, "0")}`;
          value.textContent = `${z.pressure.toFixed(0)} kPa · ${z.isolated ? "Isolated" : z.leak ? "Leaking" : "Open"}`;
          if (!z.safe) value.className = "pressureDanger";
          row.append(label, value);
          return row;
        }),
      );
      (get("deckDrill") as HTMLButtonElement).disabled =
        zone.leak || zone.isolated || zone.pressure !== 100;
      (get("deckIsolate") as HTMLButtonElement).disabled = zone.isolated;
      (get("deckRepair") as HTMLButtonElement).disabled =
        !zone.isolated || !zone.leak || zone.repairTicks !== null;
      (get("deckReopen") as HTMLButtonElement).disabled = !zone.canReopen;
    }
    if (!get("deckLogisticsPanel").hidden) {
      const accounts = get("deckAccounts");
      if (ops.enabled) {
        const rows = [
          ["Station balance", "$" + ops.balance.toLocaleString()],
          ["Materials", ops.materials],
          ["Life-support supplies", ops.supplies],
          ["Crew target", ops.crewTarget],
          ["Daily supply demand", ops.demand],
          ["Daily payroll", "$" + ops.dailyWages.toLocaleString()],
          [
            "Supply reserve",
            ops.reserveDays === null
              ? "No current demand"
              : `${ops.reserveDays} days`,
          ],
          ["Construction spent", "$" + ops.construction.toLocaleString()],
          ["Freight spent", "$" + ops.shipping.toLocaleString()],
          ["Payroll spent", "$" + ops.wages.toLocaleString()],
          ["Research revenue", "$" + ops.revenue.toLocaleString()],
        ];
        accounts.replaceChildren(
          ...rows.map(([name, value]) => {
            const row = document.createElement("div");
            row.className = "stationMetric";
            const label = document.createElement("span"),
              output = document.createElement("b");
            label.textContent = String(name);
            output.textContent = String(value);
            row.append(label, output);
            return row;
          }),
        );
      } else
        accounts.textContent =
          "Transfer funds to activate an independent station account. Crew operations then require delivered supplies.";
      const kind = (get("deckCargo") as HTMLSelectElement).value;
      const available =
        kind === "material" ? ops.sourceMaterials : ops.sourceSupplies;
      const orbital =
        kind === "material" ? ops.orbitalMaterials : ops.orbitalSupplies;
      get("deckSource").textContent =
        `${ops.sourceName}: ${available.toLocaleString()} units available. Earth orbital stock: ${orbital.toLocaleString()}. Available city funding $${ops.sourceFunding.toLocaleString()}.`;
      (get("deckCharter") as HTMLButtonElement).disabled =
        !ops.enabled || !ops.berths || available === 0;
      (get("deckCollect") as HTMLButtonElement).disabled =
        !ops.enabled || !ops.berths || orbital === 0;
      get("deckBerths").textContent =
        `${ops.berths} powered berths | ${ops.ships.length}/16 shipments`;
      get("deckShips").replaceChildren(
        ...ops.ships.map((ship) => {
          const row = document.createElement("div");
          const timing =
            ship.status === "flight"
              ? `arrival in ${Math.ceil((ship.arrival - d!.tick) / 10)}s`
              : ship.status === "waiting"
                ? "waiting for berth"
                : `${ship.remaining}s unloading`;
          row.textContent = `#${ship.id} ${ship.quantity} ${ship.cargo === "material" ? "materials" : "supplies"} from ${ship.source} | ${timing}`;
          return row;
        }),
      );
      if (!ops.ships.length)
        get("deckShips").textContent = "No active shipments.";
      get("deckResearchInfo").textContent =
        `${ops.researchData} data units available. ${ops.sourceName} can purchase ${ops.researchDemand} units at $250 per unit. Staffed research consoles use one material per data unit each day.`;
      (get("deckApplyCrew") as HTMLButtonElement).disabled = !ops.enabled;
      (get("deckExportData") as HTMLButtonElement).disabled =
        !ops.enabled || !ops.researchData || !ops.researchDemand;
    }
    if (!get("deckOverviewPanel").hidden) {
      const metrics = [
        ["Modeled occupancy capacity", `${d.capacity} (${d.limiting})`],
        ["Crew currently on this deck", d.crew.length],
        ["Crew assigned to this deck", d.assignedCrew],
        ["Station crew", d.stationCrew],
        ["Station open tiles", d.stationFree],
        ["Beds in isolated zones", d.safety.blockedBeds],
        ["Beds", d.beds],
        ["Oxygen capacity", d.air],
        ["Water capacity", d.water],
        ["Power balance", d.power],
        ["Paying account", d.payerName],
        ["Available funding", "$" + d.cash.toLocaleString()],
        ["Materials on hand", d.materials],
      ];
      get("deckOverviewMetrics").replaceChildren(
        ...metrics.map(([name, value]) => {
          const row = document.createElement("div");
          row.textContent = `${name} | ${value}`;
          return row;
        }),
      );
      const jobs = d.revision
        ? [
            ...d.hulls.map((h, i) => ({
              name: `Module ${i + 1}`,
              ready: h.ready,
            })),
            ...d.rooms.map((r) => ({
              name: d!.catalog[r.kind][0],
              ready: r.ready,
            })),
          ].filter((j) => j.ready > d!.tick)
        : [];
      get("deckQueue").textContent = jobs.length
        ? `${jobs.length} pending installations. Last completion in ${Math.ceil(pending / 10)}s.`
        : "No pending installations";
    }
    const [, w1, l, , beds, p, a, v] = d.catalog[rooms.selectedIndex];
    const details = [
      beds ? beds + " beds" : "",
      p ? "Power " + p : "",
      a ? "Air +" + a : "",
      v ? "Water +" + v : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const deckName = (index: number) =>
      "Deck " + String(index + 1).padStart(2, "0");
    get("deckHint").textContent =
      member && now >= expires
        ? `Crew ${member.id + 1} / Home ${member.homeName} (${deckName(member.homeDeck)}) / Work ${member.workName} (${deckName(member.workDeck)}) / ${member.liftTo !== null ? `Lift to ${deckName(member.liftTo)}` : `${member.from.every((n, i) => member.to[i] === n) ? "At" : "Heading to"} ${member.targetName} (${deckName(member.targetDeck)})`} / Esc to exit shift view`
        : now < expires
          ? notice
          : !zone.safe
            ? "Deck isolated: repair the pressure seal and reopen through Safety."
            : !d.revision
              ? "Preview · 20 habitat sectors · 14 core, research and cargo modules · " +
                d.rooms.length +
                " facilities"
              : pending
                ? "Assembly · " +
                  Math.ceil(pending / 10) +
                  "s remaining" +
                  (paused() ? " · Resume to build" : "")
                : remove
                  ? "Select a facility to dismantle · No refund"
                  : hover?.room !== undefined
                    ? d.catalog[d.rooms[hover.room].kind][0] + " · Occupied"
                    : w1 +
                      "×" +
                      l +
                      "   " +
                      details +
                      "   ·   Place beside an aisle or use + to extend a wing";
  }
  async function request(action?: object, approval?: Assessment) {
    if (!panel.open) return;
    const requestEpoch = epoch;
    if (action) {
      if (!d || d.deckIndex !== desiredDeck)
        return status("Wait for the selected deck");
      const deadline = performance.now() + 2000;
      while (
        waiting &&
        panel.open &&
        epoch === requestEpoch &&
        performance.now() < deadline
      )
        await new Promise((resolve) => setTimeout(resolve, 25));
      if (
        !panel.open ||
        epoch !== requestEpoch ||
        (approval && review?.quote !== approval)
      )
        return;
    }
    if (review && action && !approval)
      return status("Approve or cancel the current proposal");
    if (waiting) {
      if (action) status("Updating station. Please retry.");
      return;
    }
    waiting = true;
    const session = epoch;
    const requestedDeck = desiredDeck;
    try {
      if (action && !approval) {
        const quote = await command<Assessment>({
          command: "station_deck",
          deck: requestedDeck,
          request: {
            revision: d!.revision,
            payer: d!.payer,
            action,
            assess: true,
          },
        });
        if (session !== epoch || requestedDeck !== desiredDeck) return;
        review = { action, quote };
        get("deckReviewTitle").textContent = quote.description
          ? "Review station order"
          : "Review construction";
        get("deckQuote").textContent = quote.description
          ? `${quote.description} Cost $${quote.cost.toLocaleString()} from ${quote.payerName}.` +
            (quote.materials
              ? ` ${quote.materials} materials. ${quote.duration / 10}s repair.`
              : "") +
            (quote.affordable ? "" : " Insufficient funds or cargo at source.")
          : `${quote.payerName} · $${quote.cost.toLocaleString()} · ${quote.materials} materials · ${quote.duration / 10}s assembly. ${quote.affordable ? "" : "Insufficient available cash or materials."} Projected capacity ${quote.forecast.capacity} (limited by ${quote.forecast.limiting}), ${quote.forecast.free} open tiles.`;
        (get("deckApprove") as HTMLButtonElement).disabled = !quote.affordable;
        district.hidden = true;
        get("deckDistrictToggle").setAttribute("aria-expanded", "false");
        get("deckTools").hidden = true;
        if (d!.revision && quote.placements.length > 1) {
          const modules = new Set(quote.placements.map((p) => p.hull + 1));
          get("deckQuote").textContent +=
            ` ${quote.placements.length} facilities in ${modules.size} ${modules.size === 1 ? "module" : "modules"}.`;
        }
        get("deckLocate").hidden =
          !d!.revision ||
          !quote.placements.some((p) => p.hull < plan.hulls.length);
        get("deckReview").hidden = false;
        return;
      }
      const next = await command<Deck>({
        command: "station_deck",
        deck: requestedDeck,
        request: action
          ? {
              revision: approval!.revision,
              payer: approval!.payer,
              expected_placements: approval!.placements.map((p) => [
                p.hull,
                p.side,
                p.row,
                p.kind,
              ]),
              action,
            }
          : null,
      });
      if (action) {
        cancelReview();
        changed();
      }
      if (session !== epoch || (!action && requestedDeck !== desiredDeck))
        return;
      desiredDeck = next.deckIndex;
      const first = !d,
        changedDeck = !!d && next.deckIndex !== d.deckIndex,
        expanded = d && next.hulls.length !== d.hulls.length;
      if (first || changedDeck || next.revision !== d?.revision) {
        plan = layout(next);
        hover = undefined;
      }
      if (next.tick !== d?.tick) received = performance.now();
      if (trackedCrew !== undefined) {
        focus = next.crew.findIndex((c) => c.id === trackedCrew);
        if (focus < 0) {
          const location = next.crewLocations.find((c) => c.id === trackedCrew);
          if (location) desiredDeck = location.deck;
          else trackedCrew = undefined;
        }
      } else focus = -1;
      d = next;
      area.hidden = !d.expanded;
      get("deckConnect").hidden =
        d.deckIndex !== 0 || d.expanded || !d.revision;
      get("deckAdd").hidden = !d.revision || d.deckCount >= 3;
      (get("deckAdd") as HTMLButtonElement).disabled =
        d.hulls[0].ready > d.tick || d.safety.zones.some((z) => !z.safe);
      if (level.options.length !== d.deckCount)
        level.replaceChildren(
          ...Array.from(
            { length: d.deckCount },
            (_, i) =>
              new Option("Deck " + String(i + 1).padStart(2, "0"), String(i)),
          ),
        );
      for (const z of d.safety.zones) {
        level.options[z.deck].textContent =
          "Deck " +
          String(z.deck + 1).padStart(2, "0") +
          (z.isolated ? " (isolated)" : "");
      }
      level.value = String(d.deckIndex);
      panel.dataset.deck = String(d.deckIndex);
      panel.dataset.decks = String(d.deckCount);
      const districtArea = get("deckDistrictArea") as HTMLSelectElement;
      districtArea.options[2].disabled = d.deckIndex > 0;
      districtArea.options[3].disabled = d.deckIndex > 0;
      if (d.deckIndex > 0 && districtArea.selectedIndex > 1)
        districtArea.selectedIndex = 0;
      if (first || expanded || changedDeck) area.selectedIndex = 0;
      panel.dataset.modules = String(d.hulls.length);
      panel.dataset.ready = String(
        next.hulls.every((h) => h.ready <= next.tick) &&
          next.rooms.every((r) => r.ready <= next.tick),
      );
      if (first)
        (get("deckCrewTarget") as HTMLInputElement).value = String(
          next.operations.crewTarget,
        );
      if (first) {
        const price = ([cash, mat]: number[]) =>
          "$" + cash.toLocaleString() + " · " + mat + " mat";
        rooms.replaceChildren(
          ...d.catalog.map(
            ([name, , , cost]) => new Option(name + " · " + price(cost)),
          ),
        );
        hulls.replaceChildren(
          ...d.shells.map(
            ([name, len, cost]) =>
              new Option(name + " +" + len * 4 + " tiles · " + price(cost)),
          ),
        );
        get("deckLaunch").textContent = "Launch outpost · " + price(d.launch);
      }
      panel.dataset.phase = d.revision ? "active" : "preview";
      panel.dataset.revision = String(d.revision);
      if (first || expanded || changedDeck) {
        const previous = {x, y, zoom, overviewZoom};
        fit();
        if (expanded && !first && !changedDeck && previous.zoom > previous.overviewZoom * 1.01) {
          x = previous.x; y = previous.y; zoom = Math.max(overviewZoom,previous.zoom);
        }
      }
      if (first && entryFocus && entryFocus.deck === next.deckIndex) {
        const [u, v] = project(entryFocus.x, entryFocus.z);
        zoom = Math.max(overviewZoom, Math.min(5, entryFocus.zoom ?? Math.max(0.55, overviewZoom * 2.5)));
        x = innerWidth / 2 - u * zoom;
        y = innerHeight / 2 - v * zoom;
      }
      if (first) entryFocus = undefined;
      if (changedDeck && focus >= 0 && trackedCrew !== undefined) {
        const member = next.crew[focus];
        const [u, v] = project(member.from[0] / 2, member.from[1] / 2);
        x = innerWidth / 2 - u * zoom;
        y = innerHeight / 2 - v * zoom;
      }
      if (action) expires = 0;
    } catch (error) {
      if (approval) cancelReview();
      status(String(error));
      get("deckHint").textContent = notice;
    } finally {
      if (session === epoch) waiting = false;
    }
  }
  function bay(e: PointerEvent) {
    const u = (e.clientX - x) / zoom / 32,
      v = (e.clientY - y) / zoom / 16;
    return plan?.bays.find(
      ({ area: [a, b, w, l] }) =>
        v + u >= a && v + u < a + w && v - u >= b && v - u < b + l,
    );
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
    moved = false;
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      const dx = e.clientX - drag[0],
        dy = e.clientY - drag[1];
      if (moved || Math.hypot(dx, dy) > 4) {
        moved = true;
        x += dx;
        y += dy;
        drag = [e.clientX, e.clientY];
        hover = undefined;
      }
    } else hover = focus >= 0 ? undefined : bay(e);
  };
  canvas.onpointercancel = () => {
    drag = undefined;
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    drag = undefined;
    if (moved || !d?.revision || e.button !== 0) return;
    if (focus >= 0) {
      focus = -1;
      trackedCrew = undefined;
      return;
    }
    if (review) return;
    const target = bay(e);
    if (!target) return status("The aisle must stay clear · Use a side bay");
    const { hull, side, row, room } = target;
    if (remove) {
      if (room !== undefined) void request({ type: "remove", index: room });
    } else
      void request({
        type: "install",
        hull,
        side,
        row,
        kind: rooms.selectedIndex,
      });
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
    if (!d) {
      if (delta > 0) panel.close();
      return;
    }
    if (delta > 0 && zoom <= overviewZoom * 1.005) {
      panel.close();
      return;
    }
    const next = Math.min(
      5,
      Math.max(overviewZoom, zoom * Math.exp(-delta * 0.0015)),
    );
    if (delta < 0) returnFocus = undefined;
    x = e.clientX + ((x - e.clientX) * next) / zoom;
    y = e.clientY + ((y - e.clientY) * next) / zoom;
    if (delta > 0 && next === overviewZoom) {
      const u = (innerWidth / 2 - x) / next / 32;
      const v = (innerHeight / 2 - y) / next / 16;
      returnFocus = {deck: d.deckIndex, x:u+v, z:v-u, zoom:Math.max(next,Math.min(zoom,1.5))};
      x = overviewX; y = overviewY;
    }
    zoom = next;
    hover = undefined;
    panel.dataset.zoom = zoom.toFixed(5);
  };
  get("deckRemove").onclick = () => {
    remove = !remove;
    get("deckRemove").setAttribute("aria-pressed", String(remove));
  };
  rooms.onchange = () => {
    remove = false;
    get("deckRemove").setAttribute("aria-pressed", "false");
  };
  get("centerDeck").onclick = () => {
    area.selectedIndex = 0;
    fit();
  };
  get("deckLaunch").onclick = () => void request({ type: "launch" });
  get("leaveDeck").onclick = () => panel.close();
  panel.onkeydown = (e) => {
    if (review && e.key === "Escape") {
      e.preventDefault();
      cancelReview();
    } else if (trackedCrew !== undefined && e.key === "Escape") {
      e.preventDefault();
      focus = -1;
      trackedCrew = undefined;
    }
    e.stopPropagation();
  };
  panel.onclose = () => {
    cancelReview();
    district.hidden = true;
    get("deckDistrictToggle").setAttribute("aria-expanded", "false");
    get("deckOverviewPanel").hidden = true;
    get("deckLogisticsPanel").hidden = true;
    get("deckSafetyPanel").hidden = true;
    get("deckSafety").setAttribute("aria-expanded", "false");
    get("deckLogistics").setAttribute("aria-expanded", "false");
    get("deckOverview").setAttribute("aria-expanded", "false");
    if (d) {
      const u = (innerWidth / 2 - x) / zoom / 32;
      const v = (innerHeight / 2 - y) / zoom / 16;
      returned(returnFocus ?? {deck: d.deckIndex, x: u + v, z: v - u, zoom});
    }
    barHome.after(bar);
    locationChanged();
    epoch++;
    waiting = false;
    cancelAnimationFrame(frame);
    clearInterval(timer);
    drag = undefined;
    lastHud = "";
    display?.close();
    d = undefined;
    window.removeEventListener("resize", fit);
  };
  return (target?: StationFocus) => {
    if (panel.open) return;
    entryFocus = target;
    returnFocus = undefined;
    desiredDeck = target?.deck ?? 0;
    focus = -1;
    trackedCrew = undefined;
    display ??= deckRenderer(canvas);
    panel.prepend(bar);
    panel.dataset.phase = "loading";
    panel.showModal();
    locationChanged();
    get("deckHint").textContent = "Opening deck…";
    rooms.onchange?.(new Event("change"));
    window.addEventListener("resize", fit);
    void request();
    timer = window.setInterval(() => void request(), 350);
    render(performance.now());
  };
}
