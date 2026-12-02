"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Area, AreaChart, Tooltip, YAxis } from "recharts";
import { usePortfolio } from "@/components/portfolio-provider";
import { formatCurrency, formatPercent } from "@/lib/format";

const GREEN = "#00c805";
const RED = "#ff5000";

const RANGES = [
  { key: "1D", days: 1, label: "Today" },
  { key: "1W", days: 7, label: "Past week" },
  { key: "1M", days: 30, label: "Past month" },
  { key: "3M", days: 90, label: "Past 3 months" },
  { key: "1Y", days: 365, label: "Past year" },
  { key: "5Y", days: 1826, label: "Past 5 years" },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

const CHART_HEIGHT = 160;

export function ValueChart() {
  // Invested + interest-earning assets only (cash, property, cars excluded).
  const { valueSeries, investedBalance: totalBalance, historyLoading } = usePortfolio();
  const [range, setRange] = useState<RangeKey>("1M");
  const [open, setOpen] = useState(true);

  // recharts' ResponsiveContainer doesn't measure under React 19 here, so we
  // size the chart ourselves (same approach as the allocation donut).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const chartW = width || 320;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Slice to the selected range and pin the final point to the live balance.
  const data = useMemo(() => {
    if (valueSeries.length === 0) return [];
    const span = RANGES.find((r) => r.key === range)!.days;
    // Anchor the window on the series' latest date (pure — avoids Date.now()).
    const lastDate = valueSeries[valueSeries.length - 1].date;
    const cutoff = new Date(new Date(lastDate).getTime() - span * 86400000)
      .toISOString()
      .slice(0, 10);
    const sliced = valueSeries.filter((p) => p.date >= cutoff);
    let points = sliced.length > 1 ? sliced : valueSeries.slice(-2);
    // Long ranges: thin to ~weekly points so the line stays light on a phone.
    if (points.length > 400) {
      const step = Math.ceil(points.length / 300);
      points = points.filter((_, i) => i % step === 0 || i === points.length - 1);
    }
    if (points.length === 0) return [];
    return points.map((p, i) =>
      i === points.length - 1 ? { ...p, value: totalBalance } : p,
    );
  }, [valueSeries, range, totalBalance]);

  const first = data[0]?.value ?? 0;
  const last = data[data.length - 1]?.value ?? 0;
  const change = last - first;
  const pct = first > 0 ? (change / first) * 100 : 0;
  const gain = change >= 0;
  const color = gain ? GREEN : RED;

  const rangeLabel = RANGES.find((r) => r.key === range)!.label;

  if (valueSeries.length === 0 && !historyLoading) return null;

  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">Investments &amp; interest</p>
      <p className="nums text-2xl font-semibold tracking-tight">{formatCurrency(totalBalance)}</p>
      {/* Range performance readout + minimize toggle */}
      <div className="mt-1 flex items-center justify-between gap-2">
        <div className={`flex items-center gap-1.5 text-sm font-medium ${gain ? "text-success" : "text-destructive"}`}>
          <span className="nums">
            {gain ? "+" : ""}
            {formatCurrency(change)}
          </span>
          <span className="nums opacity-70">({formatPercent(pct)})</span>
          <span className="text-xs font-normal text-muted-foreground">{rangeLabel}</span>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Minimize chart" : "Expand chart"}
          className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </div>

      {open && (
        <>
      <div ref={wrapRef} className="relative mt-2 w-full" style={{ height: CHART_HEIGHT }}>
        {data.length > 1 && (
          <AreaChart
            width={chartW}
            height={CHART_HEIGHT}
            data={data}
            margin={{ top: 6, right: 0, bottom: 0, left: 0 }}
          >
            <defs>
              <linearGradient id="valueFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <Tooltip
              cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
                color: "var(--popover-foreground)",
              }}
              labelStyle={{ color: "var(--muted-foreground)" }}
              formatter={(v) => [formatCurrency(Number(v)), "Value"] as [string, string]}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={color}
              strokeWidth={2}
              fill="url(#valueFill)"
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 3, fill: color, strokeWidth: 0 }}
            />
          </AreaChart>
        )}
      </div>

      {/* Range toggles */}
      <div className="mt-1 flex items-center gap-1">
        {RANGES.map((r) => (
          <button
            key={r.key}
            onClick={() => setRange(r.key)}
            className={
              range === r.key
                ? "rounded-md bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary-strong"
                : "rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            }
          >
            {r.key}
          </button>
        ))}
      </div>
        </>
      )}
    </div>
  );
}
