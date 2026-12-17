import type { Metadata } from "next";
import { Card, PageHeader, cx } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { pct } from "@/lib/domain/dashboard";
import { loadGoals, syncGoalAchievements } from "@/lib/ledger/budgets";
import { loadLedger } from "@/lib/ledger/server";
import { formatMinor, minorToInput } from "@/lib/money";
import { GOAL_TYPES } from "@/lib/reference";
import { deleteContributionAction, deleteGoalAction, setGoalStatusAction } from "./actions";
import { ContributionForm, GoalForm, Toggle } from "./goal-forms";

export const metadata: Metadata = { title: "Goals" };

const STATUS_LABEL: Record<string, string> = { active: "Active", achieved: "Achieved", paused: "Paused", abandoned: "Stopped" };

function dateText(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export default async function GoalsPage() {
  const { currencies, wallets, baseCurrency, today } = await loadLedger();
  const goals = await loadGoals();
  await syncGoalAchievements(goals);
  const typeLabel = new Map<string, string>(GOAL_TYPES.map((t) => [t.value, t.label]));
  const saveWallets = wallets.filter((w) => !w.archived_at && w.type !== "loan" && w.type !== "credit_card").map(({ id, name, currency }) => ({ id, name, currency }));
  const order = { active: 0, paused: 1, achieved: 2, abandoned: 3 } as Record<string, number>;
  goals.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));

  return (
    <>
      <PageHeader title="Goals" description="Save towards what matters. Progress follows a linked account or the contributions you record." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {goals.length === 0 && <Card><p className="text-sm text-muted">No goals yet. Add your first one.</p></Card>}
          {goals.map((g) => {
            const pr = g.progress;
            const f = (m: number) => formatMinor(m, g.cur);
            return (
              <Card key={g.id} aria-labelledby={`goal-${g.id}`} data-testid={`goal-${g.name}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 id={`goal-${g.id}`} className="font-semibold">{g.name}</h2>
                    <p className="text-xs text-muted">
                      {typeLabel.get(g.type)} · {STATUS_LABEL[g.status]}{g.target_date ? ` · by ${dateText(g.target_date)}` : ""}
                      {g.linkedWalletName ? ` · tracks ${g.linkedWalletName}` : ""}
                    </p>
                  </div>
                  <p className="tabular text-right text-sm"><span className="text-lg font-semibold">{f(pr.current)}</span><br /><span className="text-muted">of {f(Number(g.target_minor))}</span></p>
                </div>
                <div className="mt-3 h-2.5 rounded-full bg-surface-2" role="progressbar" aria-label={`${g.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pr.progress * 100)}>
                  <div className={cx("h-full rounded-full", pr.achieved ? "bg-success" : "bg-accent")} style={{ width: `${Math.max(pr.progress > 0 ? 2 : 0, pr.progress * 100)}%` }} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-muted">Progress</dt><dd className="tabular font-medium">{pct(pr.progress)}</dd></div>
                  <div><dt className="text-xs text-muted">Remaining</dt><dd className="tabular font-medium">{f(pr.remaining)}</dd></div>
                  <div>
                    <dt className="text-xs text-muted">Suggested {pr.frequency === "weekly" ? "weekly" : "monthly"}</dt>
                    <dd className="tabular font-medium">{pr.recommended === null ? "Set a target date" : pr.achieved ? "Done" : f(pr.recommended)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Pace</dt>
                    <dd className={cx("font-medium", pr.onTrack === false && "text-danger", pr.onTrack && "text-success")}>
                      {pr.achieved ? "Reached" : pr.overdue ? "Past target date" : pr.onTrack === null ? "—" : pr.onTrack ? "On track" : `Behind (aim: ${f(pr.expected ?? 0)} by today)`}
                    </dd>
                  </div>
                </dl>
                {pr.recommended !== null && !pr.achieved && pr.periodsLeft !== null && (
                  <p className="mt-2 text-xs text-muted">
                    Saving {f(pr.recommended)} {pr.frequency === "weekly" ? "a week" : "a month"} for {pr.periodsLeft} {pr.frequency === "weekly" ? "week" : "month"}{pr.periodsLeft === 1 ? "" : "s"} reaches {f(Number(g.target_minor))} by {dateText(g.target_date!)}.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-start gap-2">
                  {!g.linked_wallet_id && g.status === "active" && (
                    <Toggle label="Record contribution"><ContributionForm goalId={g.id} today={today} /></Toggle>
                  )}
                  <Toggle label="Edit">
                    <GoalForm currencies={currencies} wallets={saveWallets} initial={{
                      id: g.id, name: g.name, type: g.type, target: minorToInput(Number(g.target_minor), g.cur.minor_units), currency: g.currency,
                      targetDate: g.target_date ?? "", contributionFrequency: g.contribution_frequency ?? "monthly", linkedWalletId: g.linked_wallet_id ?? "",
                      starting: Number(g.starting_minor) ? minorToInput(Number(g.starting_minor), g.cur.minor_units) : "",
                    }} />
                  </Toggle>
                  {g.status === "active" && (
                    <form action={setGoalStatusAction}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="status" value="paused" />
                      <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs" pendingText="…">Pause</SubmitButton></form>
                  )}
                  {(g.status === "paused" || g.status === "abandoned" || (g.status === "achieved" && !pr.achieved)) && (
                    <form action={setGoalStatusAction}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="status" value="active" />
                      <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs" pendingText="…">Resume</SubmitButton></form>
                  )}
                  <form action={deleteGoalAction}><input type="hidden" name="id" value={g.id} />
                    <SubmitButton variant="ghost" className="min-h-9 px-2 text-xs text-danger" pendingText="…" aria-label={`Delete goal ${g.name}`}>Delete</SubmitButton></form>
                </div>
                {g.contributions.length > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-muted">Contributions ({g.contributions.length})</summary>
                    <ul className="mt-2 divide-y divide-border">
                      {g.contributions.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                          <span>{dateText(c.occurred_on)}{c.note ? ` · ${c.note}` : ""}</span>
                          <span className="flex items-center gap-2">
                            <span className="tabular font-medium">{Number(c.amount_minor) > 0 ? "+" : "−"}{f(Math.abs(Number(c.amount_minor)))}</span>
                            <form action={deleteContributionAction}><input type="hidden" name="id" value={c.id} />
                              <SubmitButton variant="ghost" className="min-h-8 px-2 text-xs" pendingText="…" aria-label="Remove contribution">Remove</SubmitButton></form>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            );
          })}
        </div>
        <Card aria-labelledby="add-goal-h" className="self-start">
          <h2 id="add-goal-h" className="mb-3 font-semibold">Add a goal</h2>
          <GoalForm currencies={currencies} wallets={saveWallets} initial={{ name: "", type: "emergency_fund", target: "", currency: baseCurrency, targetDate: "", contributionFrequency: "monthly", linkedWalletId: "", starting: "" }} />
        </Card>
      </div>
    </>
  );
}
