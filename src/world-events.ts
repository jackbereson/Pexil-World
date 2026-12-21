import { formatMoney } from "./money";
import type { Area } from "./planning";
import type { ManagedCity } from "./management";
import "./world-events.css";

export type WeatherKind =
  | "clear_weather"
  | "light_rain"
  | "heavy_rain"
  | "thunderstorm"
  | "fog"
  | "high_winds"
  | "heat_wave"
  | "cold_spell"
  | "snow_ice"
  | "drought"
  | "martian_dust_storm"
  | "thermal_extremes"
  | "marine_storm";
export type EventKind =
  | "flood"
  | "fire"
  | "safety"
  | "power_shortage"
  | "water_shortage"
  | "waste_overload"
  | WeatherKind
  | "urban_heat_island"
  | "smog"
  | "structural_risk"
  | "transit_disruption"
  | "health_pressure"
  | "housing_pressure"
  | "city_festival"
  | "concert"
  | "sports_tournament"
  | "service_access_concern"
  | "fiscal_pressure"
  | "supply_disruption"
  | "life_support_shortage"
  | "persistent_pollution"
  | "earthquake"
  | "landslide"
  | "industrial_explosion";
export type EventPhase =
  "forecast" | "active" | "recovering" | "resolved" | "cancelled";
export type WorldEvent = {
  id: string;
  kind: EventKind;
  phase: EventPhase;
  created: number;
  starts: number;
  ends: number | null;
  severity: number;
  area: Area | null;
  sites: number[];
  affected: number;
  roads: number;
  amount: number;
  condition_loss: number;
};
export type WorldEvents = {
  tick: number;
  day: number;
  year: number;
  day_of_year: number;
  automatic_floods: boolean;
  events: WorldEvent[];
};

const titles: Record<EventKind, string> = {
  flood: "River flood",
  fire: "Building fire",
  safety: "Safety incident",
  power_shortage: "Power shortage",
  water_shortage: "Water shortage",
  waste_overload: "Waste backlog",
  clear_weather: "Clear weather",
  light_rain: "Light rain",
  heavy_rain: "Heavy rainfall",
  thunderstorm: "Thunderstorm",
  fog: "Fog",
  high_winds: "High winds",
  heat_wave: "Heat wave",
  cold_spell: "Cold spell",
  snow_ice: "Snow and ice",
  drought: "Drought",
  urban_heat_island: "Urban heat island risk",
  smog: "Smog alert",
  structural_risk: "Structural emergency",
  transit_disruption: "Transit disruption",
  health_pressure: "Healthcare pressure",
  housing_pressure: "Housing pressure",
  city_festival: "City festival",
  concert: "Concert",
  sports_tournament: "Sports tournament",
  service_access_concern: "Service access concern",
  fiscal_pressure: "Budget pressure",
  supply_disruption: "Supply disruption",
  life_support_shortage: "Life support shortage",
  persistent_pollution: "Persistent pollution",
  martian_dust_storm: "Martian dust storm",
  thermal_extremes: "Thermal extremes",
  marine_storm: "Marine storm",
  earthquake: "Earthquake",
  landslide: "Landslide",
  industrial_explosion: "Industrial explosion",
};
const icons: Record<EventKind, string> = {
  flood: "recovery",
  fire: "fire-alert",
  safety: "safety",
  power_shortage: "utilities",
  water_shortage: "water",
  waste_overload: "waste",
  clear_weather: "sun",
  light_rain: "light-rain",
  heavy_rain: "heavy-rain",
  thunderstorm: "thunderstorm",
  fog: "fog",
  high_winds: "high-winds",
  heat_wave: "heat-wave",
  cold_spell: "cold-spell",
  snow_ice: "snow-ice",
  drought: "drought",
  urban_heat_island: "heat-wave",
  smog: "smog",
  structural_risk: "structural-risk",
  transit_disruption: "transit-disruption",
  health_pressure: "health",
  housing_pressure: "home",
  city_festival: "festival",
  concert: "concert",
  sports_tournament: "sports-tournament",
  service_access_concern: "petition",
  fiscal_pressure: "finance",
  supply_disruption: "logistics",
  life_support_shortage: "life-support-alert",
  persistent_pollution: "ecology",
  martian_dust_storm: "dust-storm",
  thermal_extremes: "thermal-extremes",
  marine_storm: "marine-storm",
  earthquake: "earthquake",
  landslide: "landslide",
  industrial_explosion: "industrial-explosion",
};
const responses: Record<EventKind, string> = {
  flood: "Plan recovery",
  fire: "Fire services",
  safety: "Safety services",
  power_shortage: "Power services",
  water_shortage: "Water services",
  waste_overload: "Waste services",
  clear_weather: "Review utilities",
  light_rain: "Review utilities",
  heavy_rain: "Prepare",
  thunderstorm: "Prepare",
  fog: "Review utilities",
  high_winds: "Prepare",
  heat_wave: "Prepare",
  cold_spell: "Prepare",
  snow_ice: "Prepare",
  drought: "Water services",
  urban_heat_island: "City services",
  smog: "City services",
  structural_risk: "Plan repair",
  transit_disruption: "Review transit",
  health_pressure: "Review healthcare",
  housing_pressure: "Assess housing",
  city_festival: "Inspect venue",
  concert: "Inspect venue",
  sports_tournament: "Inspect venue",
  service_access_concern: "Review services",
  fiscal_pressure: "Review budget",
  supply_disruption: "Review logistics",
  life_support_shortage: "Arrange supplies",
  persistent_pollution: "Review policy",
  martian_dust_storm: "Prepare reserves",
  thermal_extremes: "Prepare reserves",
  marine_storm: "Prepare",
  earthquake: "Mobilize repair",
  landslide: "Mobilize repair",
  industrial_explosion: "Fire services",
};
const weatherMetrics: Record<
  WeatherKind,
  { label: string; unit: string; impact?: string }
> = {
  clear_weather: { label: "Temperature", unit: "°C" },
  light_rain: {
    label: "Rainfall",
    unit: "mm/day",
    impact: "Road movement −17%",
  },
  heavy_rain: {
    label: "Rainfall",
    unit: "mm/day",
    impact: "Road movement −25%",
  },
  thunderstorm: {
    label: "Rainfall",
    unit: "mm/day",
    impact: "Road movement −25%",
  },
  fog: { label: "Visibility", unit: "m", impact: "Road movement −25%" },
  high_winds: {
    label: "Wind speed",
    unit: "km/h",
    impact: "Road movement −25%",
  },
  heat_wave: {
    label: "Temperature",
    unit: "°C",
    impact: "Power +25% · Water +20%",
  },
  cold_spell: { label: "Below freezing", unit: "°C", impact: "Power +20%" },
  snow_ice: {
    label: "Snowfall",
    unit: "cm/day",
    impact: "Power +20% · Road movement −33%",
  },
  drought: { label: "Water demand increase", unit: "%", impact: "Power +10%" },
  martian_dust_storm: {
    label: "Wind speed",
    unit: "km/h",
    impact: "Power +20% · Water +5% · Road movement −25%",
  },
  thermal_extremes: {
    label: "Thermal swing",
    unit: "°C",
    impact: "Power +25%",
  },
  marine_storm: {
    label: "Wind speed",
    unit: "km/h",
    impact: "Road movement −25%",
  },
};
export function isWeather(kind: EventKind): kind is WeatherKind {
  return Object.hasOwn(weatherMetrics, kind);
}
function isVenue(kind: EventKind) {
  return (
    kind === "city_festival" ||
    kind === "concert" ||
    kind === "sports_tournament"
  );
}
type EventCity = Pick<
  ManagedCity,
  | "id"
  | "name"
  | "founded"
  | "terrain"
  | "world_events"
  | "services"
  | "utilities"
  | "sites"
  | "buses"
  | "strategy"
  | "specializations"
  | "logistics"
  | "treasury"
  | "committed"
>;
type EventMetric = {
  label: string;
  value: string;
  icon: string;
  emphasis?: boolean;
};
const count = (value: number) => value.toLocaleString("en-US");
function elapsed(ticks: number, forecast = false) {
  const duration = (Math.max(0, ticks) * 1440) / 3600;
  const minutes = forecast ? Math.ceil(duration) : Math.floor(duration);
  if (minutes >= 1440)
    return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
function eventMetrics(event: WorldEvent, city: EventCity): EventMetric[] {
  const site = event.sites[0];
  const location =
    event.area?.name ?? (site === undefined ? city.name : `Site #${site}`);
  const result: EventMetric[] = [
    { label: "Location", value: location, icon: "map" },
  ];
  if (isWeather(event.kind)) {
    const weather = weatherMetrics[event.kind];
    result.push({
      label: weather.label,
      value: `${count(event.amount)} ${weather.unit}`,
      icon: icons[event.kind],
      emphasis: event.severity > 1,
    });
    if (weather.impact)
      result.push({
        label:
          event.phase === "forecast" ? "Expected effect" : "Current effect",
        value: weather.impact,
        icon: "gauge",
        emphasis: true,
      });
  } else if (event.kind === "earthquake" || event.kind === "landslide" || event.kind === "industrial_explosion") {
    result.push({
      label: "Affected buildings",
      value: count(event.affected),
      icon: "city",
      emphasis: true,
    });
    result.push({
      label: "Condition lost",
      value: `${count(event.condition_loss)} pts`,
      icon: "repair",
      emphasis: event.condition_loss > 0,
    });
    if (event.kind === "industrial_explosion") {
      result.push({ label: "Blast origin", value: `Site #${event.sites[0]}`, icon: "industrial-explosion" });
      const fire = city.services.incidents.find(incident => incident.site === event.sites[0] && incident.kind === "fire" && incident.created === event.starts);
      if (fire) result.push({ label: "Secondary fire", icon: "fire-alert", value: {
        waiting: "Awaiting dispatch", responding: "Responding", resolved: "Contained", damage: "Repair required",
      }[fire.status], emphasis: fire.status === "waiting" });
    }
  } else if (
    event.kind === "urban_heat_island" ||
    event.kind === "smog" ||
    event.kind === "structural_risk"
  ) {
    result.push({
      label: "Affected sites",
      value: count(event.affected),
      icon: "city",
      emphasis: true,
    });
    if (event.kind === "structural_risk" && current(event)) {
      const condition = Math.min(
        100,
        ...event.sites.map((site) => city.sites[site]?.condition ?? 100),
      );
      result.push({
        label: "Lowest condition",
        value: `${condition}%`,
        icon: "repair",
        emphasis: true,
      });
    }
  } else if (event.kind === "transit_disruption") {
    result.push({
      label: "Blocked routes",
      value: count(event.amount),
      icon: "bus",
      emphasis: true,
    });
    if (current(event))
      result.push({
        label: "Waiting / on board",
        value: count(
          city.buses.routes
            .filter((route) => route.blocked)
            .reduce(
              (sum, route) =>
                sum +
                route.queues[0].length +
                route.queues[1].length +
                route.onboard.length,
              0,
            ),
        ),
        icon: "staff",
      });
  } else if (event.kind === "health_pressure") {
    result.push({
      label: "Patient capacity gap",
      value: count(event.amount),
      icon: "health",
      emphasis: true,
    });
    if (current(event))
      result.push({
        label: "Patients reported",
        value: count(city.services.patients),
        icon: "staff",
      });
  } else if (event.kind === "housing_pressure") {
    result.push({
      label: "Housing occupancy",
      value: `${event.amount}%`,
      icon: "home",
      emphasis: true,
    });
    const day = city.strategy.history.at(-1);
    if (current(event) && day)
      result.push({
        label: "Occupied / capacity",
        value: `${count(day.occupied)} / ${count(day.housing)}`,
        icon: "city",
      });
  } else if (isVenue(event.kind)) {
    result.push({
      label:
        event.phase === "forecast" ? "Scheduled capacity" : "Current bookings",
      value: count(event.amount),
      icon: "staff",
    });
    const venue = city.specializations?.facilities[String(site)];
    if (event.phase === "active" && venue) {
      result.push({
        label: "Session capacity",
        value: count(venue.slots),
        icon: "gauge",
      });
      result.push({
        label: "Completed visits (total)",
        value: count(venue.visits),
        icon: "calendar",
      });
    }
  } else if (event.kind === "service_access_concern") {
    result.push({
      label: "Unserved share",
      value: `${event.amount}%`,
      icon: "services",
      emphasis: true,
    });
    const day = city.strategy.history.at(-1);
    if (current(event) && day)
      result.push({
        label: "Satisfaction",
        value: `${day.satisfaction}%`,
        icon: "satisfaction",
      });
  } else if (event.kind === "fiscal_pressure") {
    result.push({
      label: "30-day projected deficit",
      value: count(event.amount),
      icon: "finance",
      emphasis: true,
    });
    if (current(event))
      result.push({
        label: "Available treasury",
        value: formatMoney(Math.max(0, city.treasury - city.committed)),
        icon: "treasury",
      });
  } else if (event.kind === "supply_disruption") {
    result.push({
      label: "Blocked shipments",
      value: count(event.amount),
      icon: "logistics",
      emphasis: true,
    });
  } else if (event.kind === "life_support_shortage") {
    result.push({
      label: "Daily reserve gap",
      value: `${count(event.amount)} units`,
      icon: "life-support-alert",
      emphasis: true,
    });
  } else if (event.kind === "persistent_pollution") {
    result.push({
      label: "Average pollution index",
      value: `${event.amount}/100`,
      icon: "smog",
      emphasis: true,
    });
    result.push({
      label: "Observed duration",
      value: "7+ days",
      icon: "calendar",
    });
  } else if (event.kind === "flood") {
    result.push({
      label: event.phase === "forecast" ? "Sites at risk" : "Flooded sites",
      value: count(event.affected),
      icon: "city",
      emphasis: event.phase !== "forecast",
    });
    if (event.phase !== "forecast") {
      result.push({
        label: "Closed roads",
        value: count(event.roads),
        icon: "road",
        emphasis: event.roads > 0,
      });
      result.push({
        label: "Condition lost",
        value: `${count(event.condition_loss)} pts`,
        icon: "repair",
        emphasis: event.condition_loss > 0,
      });
    }
  } else if (event.kind === "fire" || event.kind === "safety") {
    const incident = city.services.incidents.find(
      (incident) => `incident-${incident.id}` === event.id,
    );
    if (current(event))
      result.push({
        label: "Building condition",
        value: `${Math.max(0, 100 - event.amount)}%`,
        icon: "repair",
        emphasis: event.amount > 0,
      });
    if (incident) {
      const status = {
        waiting: "Awaiting dispatch",
        responding: "Responding",
        resolved: "Contained",
        damage: "Repair required",
      }[incident.status];
      result.push({
        label: "Response",
        value: status,
        icon: event.kind === "fire" ? "fire-alert" : "safety",
        emphasis: incident.status === "waiting",
      });
      if (incident.station !== null)
        result.push({
          label: "Responder station",
          value: `Site #${incident.station}`,
          icon: "services",
        });
    }
  } else {
    result.push({
      label: "Affected sites",
      value: count(event.affected),
      icon: "city",
      emphasis: true,
    });
    if (event.kind === "waste_overload") {
      result.push({
        label: "Outstanding waste",
        value: `${count(event.amount)} units`,
        icon: "waste",
        emphasis: true,
      });
      if (current(event))
        result.push({
          label: "Collection capacity",
          value: `${count(Object.values(city.utilities.waste.facilities).reduce((sum, facility) => sum + facility.capacity, 0))} units`,
          icon: "gauge",
        });
    } else {
      const grid =
        event.kind === "power_shortage"
          ? city.utilities.power
          : city.utilities.water;
      result.push({
        label: "Supply deficit",
        value: `${count(event.amount)} units`,
        icon: icons[event.kind],
        emphasis: true,
      });
      if (current(event))
        result.push({
          label: "Delivered / required",
          value: `${count(grid.delivered)} / ${count(grid.demand)}`,
          icon: "gauge",
        });
    }
  }
  return result;
}
function current(event: WorldEvent) {
  return event.phase !== "resolved" && event.phase !== "cancelled";
}
function button(label: string, action: () => void) {
  const result = document.createElement("button");
  result.type = "button";
  result.textContent = label;
  result.onclick = action;
  return result;
}

export class EventCenter {
  private readonly toggle = button("Events", () => this.open());
  private readonly tray = document.createElement("div");
  private readonly eventButtons = new Map<EventKind, HTMLButtonElement>();
  private readonly badge = document.createElement("span");
  private readonly panel = document.createElement("section");
  private readonly heading = document.createElement("h2");
  private readonly headingIcon = document.createElement("img");
  private readonly summary = document.createElement("p");
  private readonly announcements = document.createElement("div");
  private readonly controls = document.createElement("div");
  private readonly search = document.createElement("input");
  private readonly list = document.createElement("div");
  private signature = "";
  private showHistory = false;
  private selected?: Area;
  private state?: WorldEvents;
  private selectedKind?: EventKind;
  private view?: { city: EventCity; tick: number; allowDisasters: boolean };
  private phases = new Map<string, EventPhase>();
  private pending = false;

  constructor(
    private readonly actions: {
      inspect(event: WorldEvent, response: boolean): void;
      schedule(area: Area): Promise<void>;
      cancel(): Promise<void>;
      automatic(enabled: boolean): Promise<void>;
    },
  ) {
    this.toggle.id = "worldEventsButton";
    this.toggle.className = "hud-status";
    this.toggle.hidden = true;
    this.toggle.setAttribute("aria-controls", "worldEventsPanel");
    this.toggle.setAttribute("aria-label", "Events");
    this.toggle.title = "Event Center";
    const icon = document.createElement("img");
    icon.className = "ui-icon";
    icon.src = "/ui-icons/events.png";
    icon.alt = "";
    icon.width = icon.height = 24;
    this.badge.className = "world-event-count";
    this.badge.hidden = true;
    this.badge.setAttribute("aria-hidden", "true");
    this.toggle.replaceChildren(icon, this.badge);
    this.tray.id = "worldEventTray";
    this.tray.setAttribute("aria-label", "Active event alerts");
    this.tray.hidden = true;
    this.tray.addEventListener("scroll", () => this.positionPanel());
    this.panel.id = "worldEventsPanel";
    this.panel.className = "panel";
    this.panel.hidden = true;
    this.panel.setAttribute("aria-label", "Event Center");
    this.heading.textContent = "Event Center";
    this.headingIcon.className = "ui-icon";
    this.headingIcon.alt = "";
    this.headingIcon.width = this.headingIcon.height = 24;
    this.headingIcon.src = "/ui-icons/events.png";
    this.heading.prepend(this.headingIcon);
    const title = document.createElement("div");
    title.className = "event-title";
    const close = button("Close", () => {
      const anchor = this.selectedKind
        ? this.eventButtons.get(this.selectedKind)
        : this.toggle;
      this.setOpen(false);
      anchor?.focus();
    });
    close.className = "event-close";
    close.title = "Close event panel";
    close.setAttribute("aria-label", "Close");
    title.append(this.heading, close);
    this.summary.id = "worldEventsSummary";
    this.summary.setAttribute("aria-live", "polite");
    this.controls.className = "event-controls";
    this.search.type = "search";
    this.search.placeholder = "Find an event";
    this.search.setAttribute("aria-label", "Filter events");
    this.search.className = "event-search";
    this.search.oninput = () => {
      this.signature = "";
      this.render();
    };
    this.list.id = "worldEventsList";
    this.panel.append(
      title,
      this.summary,
      this.controls,
      this.search,
      this.list,
    );
    this.announcements.className = "event-announcements";
    this.announcements.setAttribute("role", "status");
    this.announcements.setAttribute("aria-live", "polite");
    const header = document.querySelector("#planningBar");
    header?.querySelector(".hud-status-group")?.append(this.toggle);
    header?.append(this.tray);
    document.body.append(this.panel, this.announcements);
    if (header) {
      // Changing the clock or balance can move the bell without resizing the bar.
      const layout = new ResizeObserver(() => this.positionPanel());
      layout.observe(header);
      for (const child of header.children) layout.observe(child);
    }
    window.addEventListener("resize", () => this.positionPanel());
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const anchor = this.selectedKind
        ? this.eventButtons.get(this.selectedKind)
        : this.toggle;
      this.setOpen(false);
      anchor?.focus();
    };
    this.panel.addEventListener("keydown", escape);
    this.tray.addEventListener("keydown", escape);
    this.toggle.addEventListener("keydown", escape);
  }

  private setOpen(open: boolean) {
    this.panel.hidden = !open;
    this.toggle.setAttribute("aria-expanded", String(open && !this.selectedKind));
    for (const [id, icon] of this.eventButtons)
      icon.setAttribute("aria-expanded", String(open && id === this.selectedKind));
    this.positionPanel();
  }

  private open(id?: EventKind) {
    if (!this.panel.hidden && this.selectedKind === id) {
      this.setOpen(false);
      return;
    }
    this.selectedKind = id;
    this.signature = "";
    this.setOpen(true);
    this.render();
  }

  private async command(action: () => Promise<void>) {
    if (this.pending) return;
    this.pending = true;
    this.panel.setAttribute("aria-busy", "true");
    this.signature = "";
    this.render();
    try {
      await action();
    } finally {
      this.pending = false;
      this.panel.setAttribute("aria-busy", "false");
      this.signature = "";
      this.render();
    }
  }

  private positionPanel() {
    if (this.toggle.hidden) return;
    if (!this.tray.hidden) {
      const bell = this.toggle.getBoundingClientRect();
      const left = Math.max(4, Math.min(bell.left - 4, window.innerWidth - this.tray.offsetWidth - 4));
      this.tray.style.left = `${left}px`;
    }
    if (this.panel.hidden) return;
    const anchor = this.selectedKind
      ? this.eventButtons.get(this.selectedKind)
      : this.toggle;
    if (!anchor) return;
    const icon = anchor.getBoundingClientRect();
    const header = anchor.closest("#planningBar")?.getBoundingClientRect();
    const top = Math.max(icon.bottom, header?.bottom ?? 0, this.tray.getBoundingClientRect().bottom) + 8;
    const width = this.panel.getBoundingClientRect().width;
    const anchorCenter = icon.left + icon.width / 2;
    let left = Math.max(
      8,
      Math.min(anchorCenter - width / 2, window.innerWidth - width - 8),
    );
    const advisor = document
      .querySelector<HTMLElement>(
        "#pexiAdvisor:not([hidden]) #pexiBubble:not([hidden])",
      )
      ?.getBoundingClientRect();
    if (
      window.innerWidth > 760 &&
      advisor &&
      advisor.width > 0 &&
      advisor.left > anchorCenter + 20 &&
      advisor.left < left + width
    ) {
      left = Math.max(8, advisor.left - width - 8);
    }
    this.panel.style.top = `${top}px`;
    this.panel.style.left = `${left}px`;
    this.panel.style.setProperty(
      "--event-pointer",
      `${Math.max(16, Math.min(width - 16, anchorCenter - left))}px`,
    );
    this.panel.style.maxHeight = `${Math.max(100, window.innerHeight - top - 12)}px`;
  }

  reset() {
    this.signature = "";
    this.hide();
    this.state = undefined;
    this.view = undefined;
    this.selectedKind = undefined;
    for (const icon of this.eventButtons.values()) icon.remove();
    this.eventButtons.clear();
    this.phases.clear();
    this.search.value = "";
  }
  hide() {
    this.toggle.hidden = true;
    this.tray.hidden = true;
    this.setOpen(false);
  }

  update(
    city: EventCity | undefined,
    selection: Area | undefined,
    tick: number,
    enabled: boolean,
    allowDisasters = true,
  ) {
    this.toggle.hidden = !enabled || !city?.founded;
    if (this.toggle.hidden || !city?.world_events) {
      this.hide();
      return;
    }
    if (this.view?.city.id !== city.id) {
      this.setOpen(false);
      this.selectedKind = undefined;
      for (const icon of this.eventButtons.values()) icon.remove();
      this.eventButtons.clear();
      this.phases.clear();
      this.search.value = "";
    }
    this.state = city.world_events;
    this.selected = selection;
    this.view = { city, tick, allowDisasters };
    const active = this.state.events.filter(current);
    const transitions = active.filter(
      (event) => this.phases.get(event.id) !== event.phase,
    );
    if (transitions.length)
      this.announcements.textContent = transitions
        .map(
          (event) =>
            `${titles[event.kind]}: ${event.phase}, severity ${event.severity} out of 5`,
        )
        .join(". ");
    this.phases = new Map(
      this.state.events.map((event) => [event.id, event.phase]),
    );
    const groups = new Map<EventKind, WorldEvent[]>();
    for (const event of active) {
      const group = groups.get(event.kind);
      if (group) group.push(event);
      else groups.set(event.kind, [event]);
    }
    for (const [kind, icon] of this.eventButtons) {
      if (groups.has(kind)) continue;
      icon.remove();
      this.eventButtons.delete(kind);
    }
    for (const [kind, events] of groups) {
      const event = events.reduce((best, next) =>
        next.severity > best.severity ||
        (next.severity === best.severity && next.phase === "active" && best.phase !== "active")
          ? next : best,
      );
      let icon = this.eventButtons.get(kind);
      if (!icon) {
        icon = button(titles[kind], () => this.open(kind));
        icon.id = `worldEvent-${kind}`;
        icon.className = "hud-status world-event-icon";
        icon.dataset.eventKind = kind;
        icon.setAttribute("aria-controls", "worldEventsPanel");
        icon.setAttribute("aria-expanded", "false");
        const image = document.createElement("img");
        image.className = "ui-icon";
        image.src = `/ui-icons/${icons[kind]}.png`;
        image.alt = "";
        image.width = image.height = 24;
        const count = document.createElement("span");
        count.className = "world-event-count";
        count.setAttribute("aria-hidden", "true");
        icon.replaceChildren(image, count);
        this.eventButtons.set(kind, icon);
        if (event.severity >= 3) this.tray.prepend(icon);
        else this.tray.append(icon);
      }
      const count = icon.querySelector<HTMLElement>(".world-event-count")!;
      count.hidden = events.length === 1;
      count.textContent = String(events.length);
      icon.dataset.eventId = event.id;
      icon.dataset.phase = event.phase;
      icon.dataset.severity = String(event.severity);
      const locations = events.map(item =>
        item.area?.name ?? (item.sites.length ? `Site #${item.sites[0]}` : city.name),
      );
      const label = `${titles[kind]}${events.length > 1 ? ` ×${events.length}` : ""} · ${event.phase} · severity ${event.severity}/5 · ${locations.join(", ")}`;
      icon.title = label;
      icon.setAttribute("aria-label", label);
    }
    if (this.selectedKind && !groups.has(this.selectedKind)) {
      this.setOpen(false);
      this.selectedKind = undefined;
    }
    this.tray.hidden = active.length === 0;
    this.toggle.setAttribute(
      "aria-label",
      active.length ? `Events (${active.length} active)` : "Events",
    );
    this.badge.textContent = String(active.length);
    this.badge.hidden = active.length === 0;
    this.render();
  }

  private render() {
    if (!this.view || !this.state || this.panel.hidden) return;
    const { city, tick, allowDisasters } = this.view;
    const selection = this.selected;
    const active = this.state.events.filter(current);
    const group = active.filter((event) => event.kind === this.selectedKind);
    const selectedEvent = group[0];
    const calendar = `Year ${Math.floor(tick / 3600 / 365) + 1} · Day ${(Math.floor(tick / 3600) % 365) + 1}`;
    const summary = selectedEvent
      ? [city.name, group.length > 1 ? `${group.length} open` : selectedEvent.area?.name, calendar]
          .filter(Boolean)
          .join(" · ")
      : `${city.name} · ${calendar} · ${active.length} open`;
    if (this.summary.textContent !== summary)
      this.summary.textContent = summary;
    const query = this.search.value.trim().toLowerCase();
    const visible = selectedEvent
      ? group
      : (this.showHistory ? this.state.events : active).filter(
          (event) =>
            !query ||
            `${titles[event.kind]} ${event.phase} ${event.area?.name ?? ""} ${event.sites.map((site) => `site #${site}`).join(" ")}`
              .toLowerCase()
              .includes(query),
        );
    const metrics = visible.map((event) => eventMetrics(event, city));
    const signature = JSON.stringify([
      city.id,
      visible,
      metrics,
      active.some((event) => event.kind === "flood"),
      this.state.automatic_floods,
      selection?.id,
      !!city.terrain,
      this.showHistory,
      allowDisasters,
      this.selectedKind,
      this.pending,
      query,
    ]);
    if (this.signature !== signature) {
      this.signature = signature;
      const title = selectedEvent ? titles[selectedEvent.kind] : "Event Center";
      this.headingIcon.src = `/ui-icons/${selectedEvent ? icons[selectedEvent.kind] : "events"}.png`;
      this.heading.replaceChildren(this.headingIcon, title);
      this.panel.setAttribute("aria-label", title);
      this.panel.dataset.view = selectedEvent ? "detail" : "overview";
      this.search.hidden = !!selectedEvent;
      this.controls.replaceChildren();
      if (!selectedEvent && city.terrain) {
        const schedule = button("Forecast flood", () => {
          const area = this.selected;
          if (area) void this.command(() => this.actions.schedule(area));
        });
        schedule.id = "scheduleWorldFlood";
        schedule.disabled =
          this.pending ||
          !allowDisasters ||
          !selection ||
          active.some((event) => event.kind === "flood");
        const automatic = button(
          this.state.automatic_floods
            ? "Automatic floods: On"
            : "Automatic floods: Off",
          () =>
            void this.command(() =>
              this.actions.automatic(!this.state?.automatic_floods),
            ),
        );
        automatic.id = "automaticWorldFloods";
        automatic.disabled =
          this.pending || (!allowDisasters && !this.state.automatic_floods);
        if (!allowDisasters)
          schedule.title = automatic.title =
            "Natural disasters are disabled for this profile";
        automatic.setAttribute(
          "aria-pressed",
          String(this.state.automatic_floods),
        );
        this.controls.append(schedule, automatic);
      }
      if (!selectedEvent)
        this.controls.append(
          button(this.showHistory ? "Active events" : "Show history", () => {
            this.showHistory = !this.showHistory;
            this.signature = "";
            this.render();
          }),
        );
      this.list.replaceChildren();
      if (!visible.length) {
        const empty = document.createElement("p");
        empty.textContent = query
          ? "No matching events."
          : this.showHistory
            ? "No recorded events."
            : "No active events or forecasts.";
        this.list.append(empty);
      }
      visible.forEach((event, index) =>
        this.list.append(this.card(event, metrics[index], !!selectedEvent)),
      );
    }
    for (const entry of this.list.querySelectorAll<HTMLElement>(
      "[data-starts]",
    )) {
      entry.textContent = elapsed(Number(entry.dataset.starts) - tick, true);
    }
    for (const entry of this.list.querySelectorAll<HTMLElement>(
      "[data-elapsed]",
    ))
      entry.textContent = elapsed(tick - Number(entry.dataset.elapsed));
    this.positionPanel();
  }

  private card(event: WorldEvent, metrics: EventMetric[], selected: boolean) {
    const card = document.createElement("article");
    card.className = "world-event-card";
    card.dataset.eventId = event.id;
    card.dataset.eventKind = event.kind;
    card.dataset.phase = event.phase;
    card.dataset.severity = String(event.severity);
    const heading = document.createElement("h3");
    heading.textContent = titles[event.kind];
    const status = document.createElement("span");
    status.className = "world-event-status";
    status.textContent =
      event.phase === "active" && event.severity >= 3
        ? "Critical"
        : event.phase === "forecast" && isVenue(event.kind)
          ? "Scheduled"
          : event.phase;
    status.setAttribute(
      "aria-label",
      `${event.phase}, severity ${event.severity} of 5`,
    );
    const severity = document.createElement("span");
    severity.className = "event-severity";
    severity.textContent = `Severity ${event.severity}/5`;
    const state = document.createElement("div");
    state.className = "event-state";
    state.append(status, severity);
    const details = document.createElement("dl");
    details.className = "event-metrics";
    const metric = (item: EventMetric) => {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      const value = document.createElement("dd");
      const icon = document.createElement("img");
      icon.src = `/ui-icons/${item.icon}.png`;
      icon.alt = "";
      icon.width = icon.height = 18;
      label.append(icon, item.label);
      value.textContent = item.value;
      if (item.emphasis) value.className = "event-metric-impact";
      row.append(label, value);
      details.append(row);
      return value;
    };
    metrics.forEach(metric);
    const controls = document.createElement("div");
    controls.className = "event-controls event-card-actions";
    const inspect = button("Inspect", () => {
      this.setOpen(false);
      this.actions.inspect(event, false);
    });
    inspect.className = "event-inspect";
    controls.append(inspect);
    if (!selected) card.append(heading);
    card.append(state, details);
    if (event.phase === "forecast") {
      const timing = metric({
        label: "Starts in",
        value: "–",
        icon: "clock",
        emphasis: true,
      });
      timing.dataset.starts = String(event.starts);
      if (event.kind === "flood") {
        const cancel = button(
          "Cancel forecast",
          () => void this.command(this.actions.cancel),
        );
        cancel.disabled = this.pending;
        cancel.className = "event-response";
        controls.append(cancel);
      } else {
        const prepare = button(responses[event.kind], () => {
          this.setOpen(false);
          this.actions.inspect(event, true);
        });
        prepare.className = "event-response";
        controls.append(prepare);
      }
    } else {
      if (current(event)) {
        const timing = metric({ label: "Elapsed", value: "–", icon: "clock" });
        timing.dataset.elapsed = String(event.starts);
        const label =
          event.kind === "fire" || event.kind === "safety" || event.kind === "industrial_explosion"
            ? event.phase === "recovering"
              ? "Plan repair"
              : responses[event.kind]
            : responses[event.kind];
        if (!(
          (event.kind === "earthquake" || event.kind === "landslide") &&
          event.condition_loss === 0
        )) {
          const response = button(label, () => {
            this.setOpen(false);
            this.actions.inspect(event, true);
          });
          response.className = "event-response";
          controls.append(response);
        }
      } else if (event.ends !== null)
        metric({
          label: "Duration",
          value: elapsed(event.ends - event.starts),
          icon: "clock",
        });
    }
    card.append(controls);
    return card;
  }
}
