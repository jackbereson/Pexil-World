import "./building-cash-effects.css";

export type SiteCashflow = {
  site: number;
  tick: number;
  reserved: number;
  spent: number;
  received: number;
};
type Report = { city_id: string; effects: SiteCashflow[] };
type Kind = "reserved" | "spent" | "received";
type FloatingCash = {
  site: number;
  kind: Kind;
  amount: number;
  queued: number;
};
type ActiveCash = FloatingCash & { element: HTMLElement; expires: number };
type ScreenPosition = { x: number; y: number };

const LIFETIME = 1950;
const MAX_VISIBLE = 6;
const MAX_PENDING = 18;

/** Sparse, screen-space feedback for financial movements at actual city parcels. */
export class BuildingCashEffects {
  private readonly layer = document.createElement("div");
  private city?: string;
  private generation = 0;
  private polling = false;
  private nextPoll = 0;
  private lastRevision = -1;
  private lastTick = -1;
  private nextLaunch = 0;
  private preferReceipt = false;
  private pending: FloatingCash[] = [];
  private active: ActiveCash[] = [];

  constructor(private readonly request: (sites: number[]) => Promise<Report>) {
    this.layer.id = "buildingCashEffects";
    this.layer.setAttribute("aria-hidden", "true");
    document.body.append(this.layer);
  }

  reset() {
    this.generation++;
    this.polling = false;
    this.nextPoll = 0;
    this.lastRevision = -1;
    this.lastTick = -1;
    this.nextLaunch = 0;
    this.preferReceipt = false;
    this.pending = [];
    this.active = [];
    this.layer.replaceChildren();
  }

  update(
    now: number,
    city: string | undefined,
    revision: number,
    tick: number,
    visibleSites: () => number[],
    position: (site: number) => ScreenPosition | undefined,
  ) {
    if (this.city !== city) {
      this.reset();
      this.city = city;
    }
    if (!city) return;
    if (!this.polling && now >= this.nextPoll && (revision !== this.lastRevision || tick !== this.lastTick)) {
      this.nextPoll = now + 650;
      this.lastRevision = revision;
      this.lastTick = tick;
      void this.poll(visibleSites(), city);
    }
    this.active = this.active.filter((effect) => {
      const anchor = position(effect.site);
      if (now >= effect.expires || !anchor) {
        effect.element.remove();
        return false;
      }
      this.place(effect.element, anchor);
      return true;
    });
    if (
      !this.pending.length ||
      now < this.nextLaunch ||
      this.active.length >= MAX_VISIBLE
    )
      return;
    this.pending = this.pending.filter((effect) => now - effect.queued < 6500);
    const occupied = new Set(this.active.map((effect) => effect.site));
    const available = (effect: FloatingCash) =>
      !occupied.has(effect.site) && position(effect.site);
    const preferred = this.pending.findIndex(
      (effect) =>
        (effect.kind === "received") === this.preferReceipt &&
        available(effect),
    );
    const index =
      preferred >= 0 ? preferred : this.pending.findIndex(available);
    if (index < 0) return;
    const [effect] = this.pending.splice(index, 1);
    const anchor = position(effect.site);
    if (!anchor) return;
    const element = document.createElement("span");
    element.className = `building-cash ${effect.kind}`;
    element.dataset.site = String(effect.site);
    element.dataset.kind = effect.kind;
    element.dataset.amount = String(effect.amount);
    element.style.setProperty(
      "--cash-drift",
      `${((effect.site % 3) - 1) * 7}px`,
    );
    const animation = document.createElement("span");
    animation.className = "building-cash-motion";
    const coin = document.createElement("img");
    coin.src = "/ui-icons/treasury.png";
    coin.alt = "";
    const value = document.createElement("span");
    value.className = "building-cash-value";
    value.textContent = `${effect.kind === "received" ? "+" : "−"}${effect.amount.toLocaleString()}`;
    animation.append(coin, value);
    if (effect.kind === "reserved") {
      const caption = document.createElement("span");
      caption.className = "building-cash-caption";
      caption.textContent = "Reserved";
      animation.append(caption);
    }
    element.append(animation);
    this.place(element, anchor);
    this.layer.append(element);
    this.active.push({ ...effect, element, expires: now + LIFETIME });
    this.preferReceipt = effect.kind !== "received";
    this.nextLaunch = now + 260 + (effect.site % 4) * 35;
  }

  private place(element: HTMLElement, anchor: ScreenPosition) {
    const transform = `translate3d(${Math.round(anchor.x)}px, ${Math.round(anchor.y)}px, 0px)`;
    if (element.style.transform !== transform) element.style.transform = transform;
  }

  private async poll(sites: number[], city: string) {
    const generation = this.generation;
    this.polling = true;
    try {
      const report = await this.request(sites);
      if (generation !== this.generation || report.city_id !== city) return;
      for (const entry of report.effects) {
        const kinds: Kind[] = entry.spent
          ? ["spent", "received"]
          : ["reserved", "received"];
        for (const kind of kinds) {
          const amount = entry[kind];
          if (!amount) continue;
          const previous = this.pending.find(
            (effect) => effect.site === entry.site && effect.kind === kind,
          );
          if (previous) previous.amount += amount;
          else
            this.pending.push({
              site: entry.site,
              kind,
              amount,
              queued: performance.now(),
            });
        }
      }
      // Keep space for both receipts and payments when a whole district settles at once.
      const payments = this.pending.filter(
        (effect) => effect.kind !== "received",
      );
      const receipts = this.pending.filter(
        (effect) => effect.kind === "received",
      );
      const paymentLimit = Math.min(
        payments.length,
        Math.max(MAX_PENDING / 2, MAX_PENDING - receipts.length),
      );
      this.pending = [
        ...payments.slice(0, paymentLimit),
        ...receipts.slice(0, MAX_PENDING - paymentLimit),
      ];
    } catch {
      // A city can be reset between the visual request and its worker response.
      if (generation === this.generation) this.lastRevision = -1;
    } finally {
      if (generation === this.generation) this.polling = false;
    }
  }
}
