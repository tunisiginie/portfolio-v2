// Privacy mode: dollar amounts render masked; percentages stay visible.
// Set by PortfolioProvider on every render so the whole tree stays in sync.
let amountsHidden = false;
export function setAmountsHidden(hidden: boolean) {
  amountsHidden = hidden;
}

export function formatCurrency(value: number, opts?: { compact?: boolean }): string {
  if (amountsHidden) return "$••••";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: opts?.compact ? "compact" : "standard",
    minimumFractionDigits: opts?.compact ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}
