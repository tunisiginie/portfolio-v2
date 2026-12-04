"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { localDay, usePortfolio } from "@/components/portfolio-provider";
import { formatCurrency } from "@/lib/format";
import { monthlyRate } from "@/lib/categories";
import type { PayFrequency } from "@/lib/types";

const FREQUENCIES: { key: PayFrequency; label: string; perMonth: number }[] = [
  { key: "monthly", label: "Monthly", perMonth: 1 },
  { key: "semimonthly", label: "Twice a month", perMonth: 2 },
  { key: "biweekly", label: "Every 2 weeks", perMonth: 26 / 12 },
  { key: "weekly", label: "Weekly", perMonth: 52 / 12 },
];

const ACCOUNT_ORDER = ["checking", "savings"];

const toNum = (s: string) => {
  const n = parseFloat(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const money = (n: number | undefined) => (n ? String(Math.round(n * 100) / 100) : "");

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Monthly income + expenses. Paychecks are logged into the chosen account;
 * expenses are deducted from it a little every day (monthly × 12 ÷ 365).
 */
export function CashflowCard() {
  const { assets, cashflow, updateCashflow, logPaycheck, removePaycheck, privacy } =
    usePortfolio();
  const [open, setOpen] = useState(true);
  const [income, setIncome] = useState(money(cashflow.monthly_income));
  const [expenses, setExpenses] = useState(money(cashflow.monthly_expenses));
  const [paying, setPaying] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(localDay());
  const [saving, setSaving] = useState(false);

  // Keep inputs in sync if the saved values change (load / another device).
  const [synced, setSynced] = useState([cashflow.monthly_income, cashflow.monthly_expenses]);
  if (synced[0] !== cashflow.monthly_income || synced[1] !== cashflow.monthly_expenses) {
    setSynced([cashflow.monthly_income, cashflow.monthly_expenses]);
    setIncome(money(cashflow.monthly_income));
    setExpenses(money(cashflow.monthly_expenses));
  }

  const accounts = useMemo(
    () =>
      assets
        .filter((a) => a.pricing_mode !== "LIVE")
        .sort((a, b) => {
          const ia = ACCOUNT_ORDER.indexOf(a.category);
          const ib = ACCOUNT_ORDER.indexOf(b.category);
          return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
        }),
    [assets],
  );

  // Default the pay-into account to the first checking account.
  useEffect(() => {
    if (cashflow.account_id && assets.some((a) => a.id === cashflow.account_id)) return;
    const checking = accounts.find((a) => a.category === "checking");
    if (checking) void updateCashflow({ account_id: checking.id });
  }, [cashflow.account_id, assets, accounts, updateCashflow]);

  const account = assets.find((a) => a.id === cashflow.account_id) ?? null;
  const freq = FREQUENCIES.find((f) => f.key === (cashflow.pay_frequency ?? "biweekly"))!;
  const monthlyIncome = cashflow.monthly_income ?? 0;
  const monthlyExpenses = cashflow.monthly_expenses ?? 0;
  const net = monthlyIncome - monthlyExpenses;
  const daily = (monthlyExpenses * 12) / 365;
  const savingsRate = monthlyIncome > 0 ? (net / monthlyIncome) * 100 : null;
  const typicalCheck = monthlyIncome > 0 ? monthlyIncome / freq.perMonth : 0;
  const paychecks = cashflow.paychecks ?? [];
  // Monthly interest across everything with an APY (credited on the 1st).
  const interestMonthly = assets
    .filter((a) => (Number(a.apy) || 0) > 0 && a.pricing_mode !== "LIVE")
    .reduce((s, a) => s + (Number(a.value) || 0) * monthlyRate(Number(a.apy)), 0);

  function saveIncome() {
    const n = toNum(income);
    if (n !== (cashflow.monthly_income ?? 0)) void updateCashflow({ monthly_income: n });
  }
  function saveExpenses() {
    const n = toNum(expenses);
    if (n !== (cashflow.monthly_expenses ?? 0)) void updateCashflow({ monthly_expenses: n });
  }

  function startPay() {
    setPayAmount(typicalCheck ? String(Math.round(typicalCheck * 100) / 100) : "");
    setPayDate(localDay());
    setPaying(true);
  }

  async function submitPay(e: React.FormEvent) {
    e.preventDefault();
    const amt = toNum(payAmount);
    if (!amt) return;
    setSaving(true);
    await logPaycheck(amt, payDate || localDay());
    setSaving(false);
    setPaying(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Banknote className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium">Cash flow</p>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Minimize cash flow" : "Expand cash flow"}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </button>
      </div>

      {/* Summary — always visible */}
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-secondary/60 px-2 py-2">
          <p className="text-[11px] text-muted-foreground">Net / month</p>
          <p className={`nums text-sm font-semibold ${net >= 0 ? "text-success" : "text-destructive"}`}>
            {net >= 0 ? "+" : "−"}
            {formatCurrency(Math.abs(net))}
          </p>
        </div>
        <div className="rounded-lg bg-secondary/60 px-2 py-2">
          <p className="text-[11px] text-muted-foreground">Spend / day</p>
          <p className="nums text-sm font-semibold">{formatCurrency(daily)}</p>
        </div>
        <div className="rounded-lg bg-secondary/60 px-2 py-2">
          <p className="text-[11px] text-muted-foreground">Savings rate</p>
          <p className="nums text-sm font-semibold">
            {savingsRate == null ? "—" : `${Math.round(savingsRate)}%`}
          </p>
        </div>
      </div>

      {interestMonthly > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Interest: <span className="nums text-success">+{formatCurrency(interestMonthly)}</span>/mo,
          added on the 1st
        </p>
      )}

      {open && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="cf-income">Monthly income</Label>
              <Input
                id="cf-income"
                type={privacy ? "password" : "text"}
                inputMode="decimal"
                value={income}
                onChange={(e) => setIncome(e.target.value)}
                onBlur={saveIncome}
                placeholder="$0"
                className="nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-expenses">Monthly expenses</Label>
              <Input
                id="cf-expenses"
                type={privacy ? "password" : "text"}
                inputMode="decimal"
                value={expenses}
                onChange={(e) => setExpenses(e.target.value)}
                onBlur={saveExpenses}
                placeholder="$0"
                className="nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="cf-freq">Paid</Label>
              <select
                id="cf-freq"
                value={freq.key}
                onChange={(e) => void updateCashflow({ pay_frequency: e.target.value as PayFrequency })}
                className={selectCls}
              >
                {FREQUENCIES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-account">Account</Label>
              <select
                id="cf-account"
                value={cashflow.account_id ?? ""}
                onChange={(e) => void updateCashflow({ account_id: e.target.value || null })}
                className={selectCls}
              >
                <option value="">Choose…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.group_name ? `${a.name} · ${a.group_name}` : a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {account && monthlyExpenses > 0 && (
            <p className="text-xs text-muted-foreground">
              Expenses come out of <span className="text-foreground">{account.name}</span> at{" "}
              <span className="nums">{formatCurrency(daily)}</span>/day, automatically.
            </p>
          )}
          {!account && (
            <p className="text-xs text-warning">
              Pick the account your pay goes into to start tracking.
            </p>
          )}

          {paying ? (
            <form onSubmit={submitPay} className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="cf-pay">Amount</Label>
                <Input
                  id="cf-pay"
                  inputMode="decimal"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="$0"
                  className="nums"
                  autoFocus
                />
              </div>
              <div className="w-36 space-y-1.5">
                <Label htmlFor="cf-pay-date">Date</Label>
                <Input
                  id="cf-pay-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={saving || !toNum(payAmount)}>
                Add
              </Button>
              <Button type="button" variant="ghost" onClick={() => setPaying(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <Button onClick={startPay} disabled={!account} className="w-full">
              <Banknote className="size-4" /> I got paid
            </Button>
          )}

          {paychecks.length > 0 && (
            <ul className="space-y-1 border-t border-border pt-2">
              {paychecks.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center justify-between px-1 py-1">
                  <div>
                    <p className="nums text-sm text-success">+{formatCurrency(p.amount)}</p>
                    <p className="nums text-xs text-muted-foreground">{p.date}</p>
                  </div>
                  <button
                    onClick={() => void removePaycheck(p.id)}
                    aria-label="Undo paycheck"
                    className="text-muted-foreground transition-colors hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
