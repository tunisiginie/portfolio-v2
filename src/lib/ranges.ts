/** Chart time ranges — shared by the value chart and the per-category % change. */
export const RANGES = [
  { key: "1D", days: 1, label: "Today" },
  { key: "1W", days: 7, label: "Past week" },
  { key: "1M", days: 30, label: "Past month" },
  { key: "3M", days: 90, label: "Past 3 months" },
  { key: "1Y", days: 365, label: "Past year" },
  { key: "5Y", days: 1826, label: "Past 5 years" },
] as const;

export type RangeKey = (typeof RANGES)[number]["key"];

/** First date (YYYY-MM-DD) inside the range, anchored on the series' last date. */
export function rangeCutoff(lastDate: string, range: RangeKey): string {
  const span = RANGES.find((r) => r.key === range)!.days;
  return new Date(new Date(lastDate).getTime() - span * 86400000).toISOString().slice(0, 10);
}
