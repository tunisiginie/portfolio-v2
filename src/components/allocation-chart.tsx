"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { ChevronDown, ChevronUp, Pencil } from "lucide-react";
import { usePortfolio } from "@/components/portfolio-provider";
import { ColorPicker } from "@/components/color-picker";
import { categoryColor, categoryLabel, resolveCategories } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";

export function AllocationChart() {
  const {
    assets,
    portfolio,
    totalBalance,
    renamePortfolio,
    setCategoryColor,
    customCategories,
    categoryOrder,
  } = usePortfolio();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [open, setOpen] = useState(true);

  // recharts' ResponsiveContainer fails to measure under React 19 here (stays
  // 0×0), so we size the PieChart ourselves. The donut diameter is governed by
  // the fixed height, so width only affects horizontal centering — we render
  // with a safe fallback width and let measurement upgrade it, so the chart is
  // never blank even if layout callbacks don't fire.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const CHART_HEIGHT = 224; // matches h-56
  const chartW = chartWidth || 280; // fallback until measured
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setChartWidth(w);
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

  const data = useMemo(() => {
    const totals = new Map<string, number>();
    for (const a of assets) {
      totals.set(a.category, (totals.get(a.category) ?? 0) + (Number(a.value) || 0));
    }
    return resolveCategories(customCategories, categoryOrder)
      .filter((c) => (totals.get(c.slug) ?? 0) > 0)
      .map((c) => ({
        slug: c.slug,
        label: c.label,
        value: totals.get(c.slug)!,
        color: categoryColor(c.slug, portfolio?.category_colors),
      }));
  }, [assets, portfolio, customCategories, categoryOrder]);

  const name = portfolio?.name ?? "My Portfolio";

  function commitName() {
    const next = draftName.trim();
    if (next && next !== name) renamePortfolio(next);
    setEditing(false);
  }

  if (data.length === 0) {
    return (
      <div className="grid h-56 place-items-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
        Your allocation chart appears once you add assets.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Header + minimize toggle */}
      <div className="flex w-full items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">Allocation</span>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Minimize allocation" : "Expand allocation"}
          className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </div>

      {open && (
        <>
      <div ref={wrapRef} className="relative flex h-56 w-full items-center justify-center">
        <PieChart width={chartW} height={CHART_HEIGHT}>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius="68%"
            outerRadius="100%"
            paddingAngle={2}
            stroke="none"
            isAnimationActive={false}
          >
            {data.map((d) => (
              <Cell key={d.slug} fill={d.color} />
            ))}
          </Pie>
          <Tooltip
            trigger="click"
            wrapperStyle={{ outline: "none" }}
            content={(props) => {
              const p = props as unknown as {
                active?: boolean;
                payload?: { payload: (typeof data)[number] }[];
              };
              if (!p.active || !p.payload?.length) return null;
              const d = p.payload[0].payload;
              const pct = totalBalance > 0 ? (d.value / totalBalance) * 100 : 0;
              return (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    color: "var(--popover-foreground)",
                    boxShadow: "var(--card-shadow)",
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 9999,
                      background: d.color,
                      display: "inline-block",
                    }}
                  />
                  {d.label} · {pct.toFixed(1)}%
                </div>
              );
            }}
          />
        </PieChart>

        {/* Editable center label */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {editing ? (
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitName();
                if (e.key === "Escape") setEditing(false);
              }}
              className="pointer-events-auto w-32 rounded-md bg-secondary px-2 py-0.5 text-center text-sm outline-none ring-1 ring-ring"
            />
          ) : (
            <button
              onClick={() => {
                setDraftName(name);
                setEditing(true);
              }}
              className="pointer-events-auto group relative flex items-center justify-center text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {name}
              <Pencil className="absolute left-full ml-1 size-3 opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          )}
          <span className="nums mt-1 text-2xl font-bold">
            {formatCurrency(totalBalance, { compact: true })}
          </span>
        </div>
      </div>

      {/* Legend with per-category color picker */}
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {data.map((d) => {
          const pct = totalBalance > 0 ? (d.value / totalBalance) * 100 : 0;
          return (
            <li key={d.slug} className="flex items-center gap-2">
              <ColorPicker
                color={d.color}
                label={categoryLabel(d.slug)}
                onChange={(c) => setCategoryColor(d.slug, c)}
              />
              <span className="truncate text-muted-foreground">{d.label}</span>
              <span className="nums ml-auto text-xs text-muted-foreground">
                {pct.toFixed(0)}%
              </span>
            </li>
          );
        })}
      </ul>
        </>
      )}
    </div>
  );
}
