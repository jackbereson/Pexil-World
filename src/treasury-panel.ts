import "./treasury-panel.css";

type Period = 1 | 7 | 30;
type CashDay = { day: number; income: number; expenses: number };
type CashTransaction = {
  id: number;
  tick: number;
  from: string;
  to: string;
  category: string;
  income: boolean;
  amount: number;
};
export type TreasuryReport = {
  city_id: string;
  name: string;
  tick: number;
  days: Period;
  treasury: number;
  committed: number;
  available: number;
  debt: number;
  forecast: number | null;
  income: Record<string, number>;
  expenses: Record<string, number>;
  chart: CashDay[];
  transactions: CashTransaction[];
  next_before: number | null;
};

const incomeCategories: Record<string, string> = {
  "Income tax": "staff",
  "Transit fares": "bus",
  "Public service fees": "services",
  "Regional exports": "logistics",
  "Development grants": "goals",
  "Loan proceeds": "debt",
  "Station transfers": "launch",
};
const expenseCategories: Record<string, string> = {
  "Public staff wages": "staff",
  Construction: "construction",
  "Construction materials": "logistics",
  "Electricity & water": "utilities",
  "Waste processing": "waste",
  Repairs: "repair",
  "Loan interest": "debt",
  "Loan principal": "finance",
  "Regional imports": "logistics",
  "Regional founding": "region",
  Research: "research",
  "Orbital program": "launch",
  "Settlement licenses": "city",
  "Civic relief": "health",
};
const money = (value: number) => value.toLocaleString();
const signed = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${money(Math.abs(value))}`;
const sum = (values: Record<string, number>) =>
  Object.values(values).reduce((total, amount) => total + amount, 0);
const date = (day: number) =>
  `Y${Math.floor(day / 365) + 1} · D${(day % 365) + 1}`;
const icon = (name: string) =>
  `<img src="/ui-icons/${name}.png" class="ui-icon" alt="">`;

export class TreasuryPanel {
  private readonly panel = document.createElement("aside");
  private readonly trigger =
    document.querySelector<HTMLButtonElement>("#cityTreasury")!;
  private cityId?: string;
  private period: Period = 30;
  private before: number | null = null;
  private pages: (number | null)[] = [];
  private generation = 0;
  private pending = false;
  private timer = 0;
  private report?: TreasuryReport;

  constructor(
    private readonly request: (
      days: Period,
      before: number | null,
    ) => Promise<TreasuryReport>,
    budget: () => void,
  ) {
    this.panel.id = "treasuryPanel";
    this.panel.hidden = true;
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-labelledby", "treasuryTitle");
    this.panel.innerHTML = `
      <div class="treasury-scroll">
        <div class="treasury-heading">${icon("treasury")}<div><h2 id="treasuryTitle">City Treasury</h2><p id="treasuryDate"></p></div>
          <button type="button" id="treasuryClose" aria-label="Close treasury">${icon("x")}</button></div>
        <div class="treasury-status" id="treasuryStatus" role="status">Loading treasury…</div>
        <div id="treasuryContent" hidden>
          <div class="treasury-summary">
            <div>${icon("treasury")}<span>Treasury<strong id="treasuryBalance"></strong></span></div>
            <div>${icon("construction")}<span>Committed<strong id="treasuryCommitted"></strong></span></div>
            <div class="treasury-available">${icon("finance")}<span>Available<strong id="treasuryAvailable"></strong></span></div>
          </div>
          <div class="treasury-periods" role="group" aria-label="Cashflow period">
            <button type="button" data-days="1">Today</button><button type="button" data-days="7">7 days</button><button type="button" data-days="30" aria-pressed="true">30 days</button>
          </div>
          <div class="treasury-breakdown">
            <div class="treasury-income"><div class="treasury-section-title">${icon("income")}<h3>Income</h3><strong id="treasuryIncomeTotal"></strong></div><div id="treasuryIncomeRows"></div></div>
            <div class="treasury-expenses"><div class="treasury-section-title">${icon("expenses")}<h3>Expenses</h3><strong id="treasuryExpensesTotal"></strong></div><div id="treasuryExpenseRows"></div></div>
          </div>
          <div class="treasury-net" id="treasuryNetCard">${icon("cashflow")}<h3>Net cashflow</h3><strong id="treasuryNet"></strong></div>
          <div class="treasury-trend"><h3>30-day cashflow</h3><div id="treasuryChart" role="img" aria-label="30-day net cashflow chart"></div>
            <div class="treasury-outlook"><div>${icon("debt")}<span>Debt<strong id="treasuryDebt"></strong></span></div><div>${icon("forecast")}<span>30-day forecast<strong id="treasuryForecast"></strong></span></div></div>
          </div>
          <div class="treasury-actions"><button type="button" id="treasuryTransactions" aria-controls="treasuryTransactionView" aria-expanded="false">${icon("service-report")}View transactions</button><button type="button" id="treasuryBudget">${icon("manage")}Budget &amp; policies</button></div>
          <div id="treasuryTransactionView" hidden><h3>Transactions</h3><div id="treasuryTransactionRows"></div><div class="treasury-page"><button id="treasuryPrevious" type="button">Previous</button><button id="treasuryNext" type="button">Next</button></div></div>
        </div>
      </div>`;
    document.body.append(this.panel);
    this.trigger.addEventListener("click", () =>
      this.panel.hidden ? this.open() : this.close(),
    );
    this.element("treasuryClose").onclick = () => this.close(true);
    this.element("treasuryBudget").onclick = () => {
      this.close();
      budget();
    };
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>(
      "[data-days]",
    )) {
      button.onclick = () => {
        this.period = Number(button.dataset.days) as Period;
        this.resetPages();
        this.reload();
      };
    }
    this.element("treasuryTransactions").onclick = () => {
      const view = this.element("treasuryTransactionView");
      view.hidden = !view.hidden;
      this.element("treasuryTransactions").setAttribute(
        "aria-expanded",
        String(!view.hidden),
      );
      if (!view.hidden) view.scrollIntoView({ block: "nearest" });
    };
    this.element("treasuryPrevious").onclick = () => {
      this.before = this.pages.pop() ?? null;
      this.reload();
    };
    this.element("treasuryNext").onclick = () => {
      if (!this.report?.next_before) return;
      this.pages.push(this.before);
      this.before = this.report.next_before;
      this.reload();
    };
    document.addEventListener("pointerdown", (event) => {
      if (
        !this.panel.hidden &&
        event.target instanceof Node &&
        !this.panel.contains(event.target) &&
        !this.trigger.contains(event.target)
      )
        this.close();
    });
    document.addEventListener(
      "keydown",
      (event) => {
        if (!this.panel.hidden && event.key === "Escape") {
          event.stopPropagation();
          this.close(true);
        }
      },
      true,
    );
    window.addEventListener("resize", () => this.position());
  }

  private element(id: string): HTMLElement {
    return this.panel.querySelector<HTMLElement>(`#${id}`)!;
  }

  update(cityId?: string) {
    if (this.cityId !== cityId) {
      this.close();
      this.cityId = cityId;
    }
    this.trigger.disabled = !cityId;
    if (!this.panel.hidden) this.position();
  }

  close(focus = false) {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.trigger.setAttribute("aria-expanded", "false");
    window.clearInterval(this.timer);
    this.generation++;
    this.pending = false;
    this.report = undefined;
    if (focus) this.trigger.focus();
  }

  private open() {
    if (!this.cityId) return;
    this.panel.hidden = false;
    this.trigger.setAttribute("aria-expanded", "true");
    this.element("treasuryTransactionView").hidden = true;
    this.element("treasuryTransactions").setAttribute("aria-expanded", "false");
    this.resetPages();
    this.position();
    this.reload();
    this.timer = window.setInterval(() => {
      void this.load();
    }, 1000);
  }

  private resetPages() {
    this.pages = [];
    this.before = null;
  }

  private reload() {
    this.generation++;
    this.pending = false;
    this.element("treasuryStatus").hidden = false;
    this.element("treasuryStatus").textContent = "Loading treasury…";
    if (!this.report) this.element("treasuryContent").hidden = true;
    (this.element("treasuryPrevious") as HTMLButtonElement).disabled = true;
    (this.element("treasuryNext") as HTMLButtonElement).disabled = true;
    void this.load();
  }

  private async load() {
    if (this.panel.hidden || this.pending || !this.cityId) return;
    const generation = this.generation;
    this.pending = true;
    try {
      const result = await this.request(this.period, this.before);
      if (generation !== this.generation || result.city_id !== this.cityId)
        return;
      if (JSON.stringify(result) !== JSON.stringify(this.report)) {
        this.report = result;
        this.render(result);
      } else {
        (this.element("treasuryPrevious") as HTMLButtonElement).disabled =
          !this.pages.length;
        (this.element("treasuryNext") as HTMLButtonElement).disabled =
          result.next_before === null;
      }
      this.element("treasuryStatus").hidden = true;
      this.element("treasuryContent").hidden = false;
      this.position();
    } catch {
      if (generation !== this.generation) return;
      this.element("treasuryStatus").textContent =
        "Treasury report unavailable. Retrying…";
      this.element("treasuryStatus").hidden = false;
    } finally {
      if (generation === this.generation) this.pending = false;
    }
  }

  private position() {
    if (this.panel.hidden) return;
    const anchor = this.trigger.getBoundingClientRect();
    const bar = document.querySelector("#planningBar")!.getBoundingClientRect();
    const width = this.panel.offsetWidth;
    const left = Math.max(
      8,
      Math.min(window.innerWidth - width - 12, anchor.left),
    );
    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${bar.bottom + 10}px`;
    this.panel.style.setProperty(
      "--treasury-pointer",
      `${Math.max(12, Math.min(width - 12, anchor.left + anchor.width / 2 - left))}px`,
    );
    this.panel.style.setProperty(
      "--treasury-height",
      `${Math.max(120, window.innerHeight - bar.bottom - 80)}px`,
    );
  }

  private render(report: TreasuryReport) {
    const text = (id: string, value: string) => {
      this.element(id).textContent = value;
    };
    const income = sum(report.income),
      expenses = sum(report.expenses),
      net = income - expenses;
    text(
      "treasuryDate",
      `${report.name} · ${date(Math.floor(report.tick / 3600))}`,
    );
    text("treasuryBalance", money(report.treasury));
    text("treasuryCommitted", money(report.committed));
    text("treasuryAvailable", money(report.available));
    text("treasuryIncomeTotal", signed(income));
    text("treasuryExpensesTotal", signed(-expenses));
    text("treasuryNet", signed(net));
    this.element("treasuryNetCard").classList.toggle("deficit", net < 0);
    text("treasuryDebt", money(report.debt));
    text(
      "treasuryForecast",
      report.forecast === null ? "—" : money(report.forecast),
    );
    this.element("treasuryForecast").classList.toggle(
      "deficit",
      report.forecast !== null && report.forecast < 0,
    );
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>(
      "[data-days]",
    ))
      button.setAttribute(
        "aria-pressed",
        String(Number(button.dataset.days) === report.days),
      );
    this.rows("treasuryIncomeRows", report.income, incomeCategories, [
      "Income tax",
      "Transit fares",
      "Public service fees",
      "Regional exports",
    ]);
    this.rows("treasuryExpenseRows", report.expenses, expenseCategories, [
      "Public staff wages",
      "Construction",
      "Electricity & water",
      "Waste processing",
      "Repairs",
      "Loan interest",
    ]);
    const peak = Math.max(
      1,
      ...report.chart.map((day) => Math.abs(day.income - day.expenses)),
    );
    this.element("treasuryChart").replaceChildren(
      ...report.chart.map((day) => {
        const bar = document.createElement("span");
        const value = day.income - day.expenses;
        bar.className = value < 0 ? "negative" : "positive";
        bar.style.setProperty(
          "--cash-height",
          `${(Math.abs(value) / peak) * 48}%`,
        );
        bar.title = `${date(day.day)} · Income ${money(day.income)} · Expenses ${money(day.expenses)} · Net ${signed(value)}`;
        return bar;
      }),
    );
    const entries = report.transactions.map((tx) => {
      const row = document.createElement("div");
      row.className = "treasury-transaction";
      const detail = document.createElement("span");
      const label = document.createElement("b");
      label.textContent = tx.category;
      const note = document.createElement("small");
      note.textContent = `${date(Math.floor(tx.tick / 3600))} · ${tx.from} → ${tx.to}`;
      detail.append(label, note);
      const amount = document.createElement("strong");
      amount.className = tx.income ? "positive" : "negative";
      amount.textContent = signed(tx.income ? tx.amount : -tx.amount);
      row.append(detail, amount);
      return row;
    });
    this.element("treasuryTransactionRows").replaceChildren(...entries);
    if (!entries.length)
      text(
        "treasuryTransactionRows",
        "No treasury transactions in this period.",
      );
    (this.element("treasuryPrevious") as HTMLButtonElement).disabled =
      !this.pages.length;
    (this.element("treasuryNext") as HTMLButtonElement).disabled =
      report.next_before === null;
  }

  private rows(
    id: string,
    values: Record<string, number>,
    icons: Record<string, string>,
    defaults: string[],
  ) {
    const total = sum(values);
    const categories = [
      ...defaults,
      ...Object.keys(values).filter((label) => !defaults.includes(label)),
    ];
    this.element(id).replaceChildren(
      ...categories.map((label) => {
        const row = document.createElement("div");
        row.className = "treasury-row";
        row.innerHTML = `${icon(icons[label] ?? "finance")}<div><span></span><div class="treasury-meter"><i></i></div></div><strong></strong>`;
        row.querySelector("span")!.textContent = label;
        const amount = values[label] ?? 0;
        row.querySelector("strong")!.textContent = money(amount);
        row.querySelector("i")!.style.width =
          `${total ? (amount / total) * 100 : 0}%`;
        return row;
      }),
    );
  }
}
