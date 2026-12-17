"use client";

import { useActionState, useMemo, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import {
  BUDGET_METHODS, COUNTRIES, EMPLOYMENT_STATUSES, GOAL_TYPES, INCOME_FREQUENCIES, INCOME_SOURCES, MONTHS,
  NOTIFICATION_TYPES, REPORT_FREQUENCIES, TIME_ZONES, WALLET_TYPES,
} from "@/lib/reference";
import type { OnboardingInput } from "@/lib/domain/onboarding";
import { completeOnboardingAction } from "./actions";

type Currency = { code: string; name: string; symbol: string };
type StarterCategory = { id: string; name: string };

type WalletRow = { name: string; type: string; currency: string; openingBalance: string; monthlyRepayment: string; interestRatePct: string };
type GoalRow = { name: string; type: string; target: string; targetDate: string };

const STEPS = ["About you", "Income", "Accounts and debts", "Categories", "Budget and goals", "Notifications and privacy"] as const;

/** Which step each error path belongs to, so the wizard can jump to the first problem. */
function stepForPath(path: string): number {
  if (path.startsWith("profile.incomeFrequency") || path.startsWith("profile.incomeSources")) return 1;
  if (path.startsWith("profile.reportFrequency")) return 5;
  if (path.startsWith("profile")) return 0;
  if (path.startsWith("wallets")) return 2;
  if (path.startsWith("customCategories") || path.startsWith("archiveCategoryIds")) return 3;
  if (path.startsWith("budget") || path.startsWith("goals")) return 4;
  return 5;
}

export function OnboardingWizard({
  fullName, currencies, starterCategories,
}: { fullName: string; currencies: Currency[]; starterCategories: StarterCategory[] }) {
  const [state, action] = useActionState(completeOnboardingAction, initialState);
  const [step, setStep] = useState(0);
  const [lastErrorState, setLastErrorState] = useState(state);

  const [profile, setProfile] = useState({
    fullName, countryCode: "NG", baseCurrency: "NGN", timeZone: "Africa/Lagos", fyStartMonth: "1",
    employmentStatus: "employed", incomeFrequency: "monthly", incomeSources: ["salary"] as string[], reportFrequency: "monthly",
  });
  const [wallets, setWallets] = useState<WalletRow[]>([
    { name: "Cash", type: "cash", currency: "NGN", openingBalance: "", monthlyRepayment: "", interestRatePct: "" },
    { name: "Main bank account", type: "bank", currency: "NGN", openingBalance: "", monthlyRepayment: "", interestRatePct: "" },
  ]);
  const [archived, setArchived] = useState<Set<string>>(new Set());
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [budget, setBudget] = useState({ budgetMethod: "category_limits", monthlyBudget: "", savingsTargetPct: "" });
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [notifications, setNotifications] = useState(() =>
    Object.fromEntries(NOTIFICATION_TYPES.map((n) => [n.value, { enabled: n.value !== "daily_summary", email: ["weekly_summary", "monthly_summary", "quarterly_report"].includes(n.value) }])),
  );
  const [consents, setConsents] = useState({ ai_insights: true, aggregate_analytics: false, marketing_email: false });

  // When the server returns errors, jump to the step holding the first one.
  if (state !== lastErrorState) {
    setLastErrorState(state);
    const first = Object.keys(state.fieldErrors ?? {})[0];
    if (first) setStep(stepForPath(first));
  }
  const fe = state.fieldErrors ?? {};
  const err = (path: string) => fe[path];

  const payload = useMemo<OnboardingInput>(() => ({
    profile: { ...profile, fyStartMonth: Number(profile.fyStartMonth) } as OnboardingInput["profile"],
    budget: budget as OnboardingInput["budget"],
    wallets: wallets as OnboardingInput["wallets"],
    archiveCategoryIds: [...archived],
    customCategories,
    goals: goals as OnboardingInput["goals"],
    notifications: NOTIFICATION_TYPES.map((n) => ({
      type: n.value,
      enabled: notifications[n.value].enabled,
      channels: ["in_app", ...(notifications[n.value].email ? ["email" as const] : [])] as ("in_app" | "email" | "push")[],
    })),
    consents,
  }), [profile, budget, wallets, archived, customCategories, goals, notifications, consents]);

  const currencySymbol = currencies.find((c) => c.code === profile.baseCurrency)?.symbol ?? "";
  const setP = (k: keyof typeof profile, v: string) => setProfile((p) => ({ ...p, [k]: v }));
  const updateWallet = (i: number, patch: Partial<WalletRow>) => setWallets((ws) => ws.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  const updateGoal = (i: number, patch: Partial<GoalRow>) => setGoals((gs) => gs.map((g, j) => (j === i ? { ...g, ...patch } : g)));

  const onCountry = (code: string) => {
    const c = COUNTRIES.find((x) => x.code === code);
    setProfile((p) => ({ ...p, countryCode: code, baseCurrency: c?.currency ?? p.baseCurrency, timeZone: c?.timeZone ?? p.timeZone }));
    if (c) setWallets((ws) => ws.map((w) => (w.currency === profile.baseCurrency ? { ...w, currency: c.currency } : w)));
  };

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name || customCategories.length >= 10) return;
    if (customCategories.some((c) => c.toLowerCase() === name.toLowerCase()) || starterCategories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setNewCategory("");
      return;
    }
    setCustomCategories((cs) => [...cs, name]);
    setNewCategory("");
  };

  const last = step === STEPS.length - 1;

  return (
    <form action={action} noValidate onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && !last) e.preventDefault(); }}>
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />

      <ol className="mb-6 grid grid-cols-6 gap-1.5" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} className={cx("h-1.5 rounded-full", i <= step ? "bg-accent" : "bg-border")} aria-current={i === step ? "step" : undefined}>
            <span className="sr-only">{`Step ${i + 1}: ${s}${i < step ? " (done)" : ""}`}</span>
          </li>
        ))}
      </ol>

      <Card>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Step {step + 1} of {STEPS.length}</p>
        <h1 className="mb-5 mt-1 text-xl font-semibold">{STEPS[step]}</h1>
        {state.error && <div className="mb-4"><Alert tone="error">{state.error}</Alert></div>}

        <div hidden={step !== 0} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Full name" htmlFor="fullName" error={err("profile.fullName")}>
              <Input id="fullName" value={profile.fullName} onChange={(e) => setP("fullName", e.target.value)} autoComplete="name" aria-invalid={!!err("profile.fullName")} />
            </Field>
          </div>
          <Field label="Country of residence" htmlFor="country" error={err("profile.countryCode")}>
            <Select id="country" value={profile.countryCode} onChange={(e) => onCountry(e.target.value)}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Preferred currency" htmlFor="currency" error={err("profile.baseCurrency")} hint="Reports and dashboards use this currency.">
            <Select id="currency" value={profile.baseCurrency} onChange={(e) => setP("baseCurrency", e.target.value)}>
              {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </Select>
          </Field>
          <Field label="Time zone" htmlFor="timeZone" error={err("profile.timeZone")}>
            <Select id="timeZone" value={profile.timeZone} onChange={(e) => setP("timeZone", e.target.value)}>
              {TIME_ZONES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Financial year starts in" htmlFor="fy" error={err("profile.fyStartMonth")}>
            <Select id="fy" value={profile.fyStartMonth} onChange={(e) => setP("fyStartMonth", e.target.value)}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Employment status" htmlFor="employment" error={err("profile.employmentStatus")}>
              <Select id="employment" value={profile.employmentStatus} onChange={(e) => setP("employmentStatus", e.target.value)}>
                {EMPLOYMENT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
        </div>

        <div hidden={step !== 1} className="flex flex-col gap-5">
          <Field label="How often do you receive income?" htmlFor="incomeFrequency" error={err("profile.incomeFrequency")}
            hint="Choose Irregular if amounts or dates vary; budgets will then use your average income.">
            <Select id="incomeFrequency" value={profile.incomeFrequency} onChange={(e) => setP("incomeFrequency", e.target.value)}>
              {INCOME_FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </Select>
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Income sources</legend>
            <div className="grid grid-cols-2 gap-2">
              {INCOME_SOURCES.map((s) => (
                <label key={s.value} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                  <input type="checkbox" className="size-4" checked={profile.incomeSources.includes(s.value)}
                    onChange={(e) => setProfile((p) => ({ ...p, incomeSources: e.target.checked ? [...p.incomeSources, s.value] : p.incomeSources.filter((x) => x !== s.value) }))} />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div hidden={step !== 2} className="flex flex-col gap-4">
          <p className="text-sm text-muted">Add the places your money lives, and any loans or credit cards you owe. For a loan or card, enter the amount you currently owe.</p>
          {err("wallets") && <Alert tone="error">{err("wallets")?.[0]}</Alert>}
          {wallets.map((w, i) => {
            const liability = w.type === "loan" || w.type === "credit_card";
            return (
              <fieldset key={i} className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-6">
                <legend className="sr-only">Account {i + 1}</legend>
                <div className="sm:col-span-3">
                  <Field label="Name" htmlFor={`w-name-${i}`} error={err(`wallets.${i}.name`)}>
                    <Input id={`w-name-${i}`} value={w.name} onChange={(e) => updateWallet(i, { name: e.target.value })} aria-invalid={!!err(`wallets.${i}.name`)} />
                  </Field>
                </div>
                <div className="sm:col-span-3">
                  <Field label="Type" htmlFor={`w-type-${i}`}>
                    <Select id={`w-type-${i}`} value={w.type} onChange={(e) => updateWallet(i, { type: e.target.value })}>
                      {WALLET_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </Select>
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Currency" htmlFor={`w-cur-${i}`} error={err(`wallets.${i}.currency`)}>
                    <Select id={`w-cur-${i}`} value={w.currency} onChange={(e) => updateWallet(i, { currency: e.target.value })}>
                      {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                    </Select>
                  </Field>
                </div>
                <div className="sm:col-span-4">
                  <Field label={liability ? "Amount owed now" : "Current balance"} htmlFor={`w-bal-${i}`} error={err(`wallets.${i}.openingBalance`)}>
                    <Input id={`w-bal-${i}`} inputMode="decimal" placeholder="0.00" value={w.openingBalance} className="tabular"
                      onChange={(e) => updateWallet(i, { openingBalance: e.target.value })} aria-invalid={!!err(`wallets.${i}.openingBalance`)} />
                  </Field>
                </div>
                {liability && (
                  <>
                    <div className="sm:col-span-3">
                      <Field label="Monthly repayment" htmlFor={`w-rep-${i}`} error={err(`wallets.${i}.monthlyRepayment`)}>
                        <Input id={`w-rep-${i}`} inputMode="decimal" placeholder="0.00" value={w.monthlyRepayment} className="tabular"
                          onChange={(e) => updateWallet(i, { monthlyRepayment: e.target.value })} />
                      </Field>
                    </div>
                    <div className="sm:col-span-3">
                      <Field label="Interest rate (% per year)" htmlFor={`w-rate-${i}`} error={err(`wallets.${i}.interestRatePct`)}>
                        <Input id={`w-rate-${i}`} inputMode="decimal" placeholder="e.g. 24" value={w.interestRatePct}
                          onChange={(e) => updateWallet(i, { interestRatePct: e.target.value })} />
                      </Field>
                    </div>
                  </>
                )}
                {wallets.length > 1 && (
                  <div className="sm:col-span-6">
                    <Button type="button" variant="ghost" className="min-h-9 px-2 text-danger" onClick={() => setWallets((ws) => ws.filter((_, j) => j !== i))}>
                      Remove {w.name || "account"}
                    </Button>
                  </div>
                )}
              </fieldset>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" disabled={wallets.length >= 20}
              onClick={() => setWallets((ws) => [...ws, { name: "", type: "digital_wallet", currency: profile.baseCurrency, openingBalance: "", monthlyRepayment: "", interestRatePct: "" }])}>
              Add account
            </Button>
            <Button type="button" variant="secondary" disabled={wallets.length >= 20}
              onClick={() => setWallets((ws) => [...ws, { name: "", type: "loan", currency: profile.baseCurrency, openingBalance: "", monthlyRepayment: "", interestRatePct: "" }])}>
              Add a loan or debt
            </Button>
          </div>
        </div>

        <div hidden={step !== 3} className="flex flex-col gap-4">
          <p className="text-sm text-muted">Untick categories you do not need. You can add subcategories and more categories later in Settings.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {starterCategories.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm">
                <input type="checkbox" className="size-4" checked={!archived.has(c.id)}
                  onChange={(e) => setArchived((s) => { const n = new Set(s); if (e.target.checked) n.delete(c.id); else n.add(c.id); return n; })} />
                {c.name}
              </label>
            ))}
            {customCategories.map((c) => (
              <div key={c} className="flex min-h-11 items-center justify-between rounded-lg border border-accent bg-accent-soft/40 px-3 text-sm">
                <span>{c}</span>
                <button type="button" className="text-xs font-semibold text-danger" onClick={() => setCustomCategories((cs) => cs.filter((x) => x !== c))} aria-label={`Remove ${c}`}>Remove</button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <Field label="Add your own category" htmlFor="newCategory" error={err("customCategories")}>
                <Input id="newCategory" value={newCategory} maxLength={60} placeholder="e.g. Generator fuel" onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCategory(); } }} />
              </Field>
            </div>
            <Button type="button" variant="secondary" className="self-end" onClick={addCategory} disabled={customCategories.length >= 10}>Add</Button>
          </div>
        </div>

        <div hidden={step !== 4} className="flex flex-col gap-5">
          <Field label="How do you want to budget?" htmlFor="budgetMethod" error={err("budget.budgetMethod")}>
            <Select id="budgetMethod" value={budget.budgetMethod} onChange={(e) => setBudget((b) => ({ ...b, budgetMethod: e.target.value }))}>
              {BUDGET_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Monthly spending budget (${currencySymbol || profile.baseCurrency})`} htmlFor="monthlyBudget" error={err("budget.monthlyBudget")} hint="Optional. You can set category limits later.">
              <Input id="monthlyBudget" inputMode="decimal" placeholder="e.g. 400,000" value={budget.monthlyBudget} className="tabular"
                onChange={(e) => setBudget((b) => ({ ...b, monthlyBudget: e.target.value }))} />
            </Field>
            <Field label="Savings target (% of income)" htmlFor="savingsTarget" error={err("budget.savingsTargetPct")} hint="Optional, e.g. 20.">
              <Input id="savingsTarget" inputMode="decimal" placeholder="e.g. 20" value={budget.savingsTargetPct}
                onChange={(e) => setBudget((b) => ({ ...b, savingsTargetPct: e.target.value }))} />
            </Field>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-semibold">Financial goals</h2>
            {goals.length === 0 && <p className="mb-3 text-sm text-muted">Optional. Examples: emergency fund, next year&apos;s rent, school fees.</p>}
            <div className="flex flex-col gap-3">
              {goals.map((g, i) => (
                <fieldset key={i} className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2">
                  <legend className="sr-only">Goal {i + 1}</legend>
                  <Field label="Goal" htmlFor={`g-name-${i}`} error={err(`goals.${i}.name`)}>
                    <Input id={`g-name-${i}`} value={g.name} onChange={(e) => updateGoal(i, { name: e.target.value })} />
                  </Field>
                  <Field label="Type" htmlFor={`g-type-${i}`}>
                    <Select id={`g-type-${i}`} value={g.type} onChange={(e) => updateGoal(i, { type: e.target.value })}>
                      {GOAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </Select>
                  </Field>
                  <Field label={`Target amount (${profile.baseCurrency})`} htmlFor={`g-target-${i}`} error={err(`goals.${i}.target`)}>
                    <Input id={`g-target-${i}`} inputMode="decimal" value={g.target} className="tabular" onChange={(e) => updateGoal(i, { target: e.target.value })} />
                  </Field>
                  <Field label="Target date" htmlFor={`g-date-${i}`} error={err(`goals.${i}.targetDate`)}>
                    <Input id={`g-date-${i}`} type="date" value={g.targetDate} onChange={(e) => updateGoal(i, { targetDate: e.target.value })} />
                  </Field>
                  <div className="sm:col-span-2">
                    <Button type="button" variant="ghost" className="min-h-9 px-2 text-danger" onClick={() => setGoals((gs) => gs.filter((_, j) => j !== i))}>Remove goal</Button>
                  </div>
                </fieldset>
              ))}
            </div>
            <Button type="button" variant="secondary" className="mt-3" disabled={goals.length >= 10}
              onClick={() => setGoals((gs) => [...gs, { name: "", type: "emergency_fund", target: "", targetDate: "" }])}>
              Add a goal
            </Button>
          </div>
        </div>

        <div hidden={step !== 5} className="flex flex-col gap-5">
          <Field label="Preferred reporting frequency" htmlFor="reportFrequency">
            <Select id="reportFrequency" value={profile.reportFrequency} onChange={(e) => setP("reportFrequency", e.target.value)}>
              {REPORT_FREQUENCIES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </Select>
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Notifications</legend>
            <div className="divide-y divide-border rounded-lg border border-border">
              {NOTIFICATION_TYPES.map((n) => (
                <div key={n.value} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4" checked={notifications[n.value].enabled}
                      onChange={(e) => setNotifications((s) => ({ ...s, [n.value]: { ...s[n.value], enabled: e.target.checked } }))} />
                    {n.label}
                  </label>
                  <label className="flex items-center gap-2 text-muted">
                    <input type="checkbox" className="size-4" disabled={!notifications[n.value].enabled} checked={notifications[n.value].email}
                      onChange={(e) => setNotifications((s) => ({ ...s, [n.value]: { ...s[n.value], email: e.target.checked } }))} />
                    Also by email
                  </label>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">Push notifications can be turned on per device after setup.</p>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Privacy choices</legend>
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-start gap-2 rounded-lg border border-border p-3">
                <input type="checkbox" className="mt-0.5 size-4" checked={consents.ai_insights} onChange={(e) => setConsents((c) => ({ ...c, ai_insights: e.target.checked }))} />
                <span><strong className="font-semibold">AI-written explanations.</strong> Your figures are calculated in our own system; an AI service only rewrites the results in plain English. It never receives your name, email or transaction notes.</span>
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-border p-3">
                <input type="checkbox" className="mt-0.5 size-4" checked={consents.aggregate_analytics} onChange={(e) => setConsents((c) => ({ ...c, aggregate_analytics: e.target.checked }))} />
                <span><strong className="font-semibold">Anonymous statistics.</strong> Include my data in anonymous totals (groups of 20 or more people) that help improve financial education. Nobody can see my records.</span>
              </label>
              <label className="flex items-start gap-2 rounded-lg border border-border p-3">
                <input type="checkbox" className="mt-0.5 size-4" checked={consents.marketing_email} onChange={(e) => setConsents((c) => ({ ...c, marketing_email: e.target.checked }))} />
                <span><strong className="font-semibold">Product news by email.</strong> Occasional updates about new features.</span>
              </label>
            </div>
          </fieldset>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <Button type="button" variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</Button>
          {last ? (
            <SubmitButton pendingText="Saving your setup…">Finish setup</SubmitButton>
          ) : (
            <Button type="button" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>Continue</Button>
          )}
        </div>
      </Card>
    </form>
  );
}
