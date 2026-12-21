const billion = 1_000_000_000;
const billions = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function formatMoney(value: number) {
  return Math.abs(value) >= billion
    ? billions.format(value / billion) + " B"
    : value.toLocaleString();
}
