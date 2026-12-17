import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { redirect } from "next/navigation";
import { getStaff, requireStaffArea } from "@/lib/auth/staff";
import { parsePeriod, type Overview } from "@/lib/domain/admin";
import { ActivityChart } from "./charts";
import { PeriodForm } from "./period-form";
import { longDate, num, pct, Section, Stat, Table, todayUtc } from "./shared";

export const metadata: Metadata = { title: "Platform" };

const AREA_LABEL: Record<string, string> = {
  home: "Dashboard", transactions: "Transactions", budgets: "Budgets", goals: "Goals", insights: "Insights", reports: "Quarterly reports", settings: "Settings",
};
const TYPE_LABEL: Record<string, string> = {
  daily_summary: "Daily summary", weekly_summary: "Weekly summary", monthly_summary: "Monthly report", quarterly_report: "Quarterly report",
  budget_alert: "Budget alert", unusual_transaction: "Unusual payment", upcoming_recurring: "Payments due",
};

export default async function AdminOverviewPage({ searchParams }: PageProps<"/admin">) {
  if ((await getStaff())?.role === "support_advisor") redirect("/admin/advisory");
  const { supabase } = await requireStaffArea("overview");
  const sp = await searchParams;
  const { from, to } = parsePeriod(sp.from, sp.to, todayUtc());
  const { data, error } = await supabase.rpc("admin_platform_overview", { p_from: from, p_to: to });
  if (error || !data) throw new Error("Could not load platform analytics");
  const o = data as unknown as Overview;

  const channel = (c: "email" | "push") => {
    const get = (s: string) => o.notifications.find((n) => n.channel === c && n.status === s)?.count ?? 0;
    const sent = get("sent"), failed = get("failed"), skipped = get("skipped");
    return [c === "email" ? "Email" : "Push", num(sent), num(failed), num(skipped), sent + failed > 0 ? pct(sent / (sent + failed)) : "—"];
  };
  const areaRows = Object.keys(AREA_LABEL).map((a) => [AREA_LABEL[a], num(o.features.areas[a] ?? 0), o.active_in_period ? pct((o.features.areas[a] ?? 0) / o.active_in_period) : "—"]);

  return (
    <>
      <PageHeader title="Platform analytics" description={`${longDate(from)} to ${longDate(to)}. Counts of people and activity only; no financial figures.`} />
      <PeriodForm from={from} to={to} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Registered users" value={num(o.total_users)} hint={`${num(o.onboarded_users)} finished setup`} testId="stat-total-users" />
        <Stat label="New registrations" value={num(o.new_users)} hint="In the period" testId="stat-new-users" />
        <Stat label="Active users" value={num(o.active_in_period)} hint="Used the app in the period" testId="stat-active" />
        <Stat label="Daily / weekly / monthly active" value={`${num(o.dau)} / ${num(o.wau)} / ${num(o.mau)}`} hint={`To ${longDate(to)}`} testId="stat-dau" />
      </div>

      <div className="mb-6"><ActivityChart data={o.daily} /></div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Retention" description="People who signed up each month and came back in the following months">
          <Table head={["Sign-up month", "People", "Month 1", "Month 2", "Month 3"]} numeric={[1, 2, 3, 4]} testId="retention"
            rows={o.retention.map((r) => [new Date(r.cohort + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), num(r.size),
              r.month1 === null ? "—" : `${r.month1}%`, r.month2 === null ? "—" : `${r.month2}%`, r.month3 === null ? "—" : `${r.month3}%`])} />
        </Section>
        <Section title="Engagement">
          <Table head={["Measure", "Value"]} numeric={[1]} testId="engagement" rows={[
            ["Average active days in the last 30 days", o.engagement.avg_active_days_30d ?? "—"],
            ["Transactions recorded in the period", num(o.engagement.transactions_created)],
            ["People who recorded transactions", num(o.engagement.users_adding_transactions)],
            ["Subscription performance", "Not applicable: no paid plans yet"],
          ]} />
        </Section>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Notification delivery" description="Delivery rate = sent ÷ (sent + failed). Skipped means a rule held it back (threshold, cap, nothing to report).">
          <Table head={["Channel", "Sent", "Failed", "Skipped", "Delivery rate"]} numeric={[1, 2, 3, 4]} testId="notification-delivery" rows={[channel("email"), channel("push")]} />
          <div className="mt-4">
            <Table head={["Type", "Sent", "Failed", "Skipped"]} numeric={[1, 2, 3]} rows={o.notifications_by_type.map((t) => [TYPE_LABEL[t.type] ?? t.type, num(t.sent), num(t.failed), num(t.skipped)])} />
          </div>
        </Section>
        <Section title="System errors" description="Server errors recorded with the page and error type only">
          <p className="mb-2 text-sm" data-testid="errors-total"><span className="tabular font-semibold">{num(o.errors.total)}</span> in the period
            {Object.keys(o.errors.by_source).length > 0 && ` (${Object.entries(o.errors.by_source).map(([s, n]) => `${s}: ${n}`).join(", ")})`}</p>
          <Table head={["When", "Where", "Error", "Reference"]} rows={o.errors.recent.map((e) => [
            new Date(e.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" }) + " UTC", `${e.source}${e.route ? ` ${e.route}` : ""}`, e.name ?? "—", e.digest ?? "—"])} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Feature use" description="People who opened each area in the period, and their share of active users">
          <Table head={["Area", "People", "Share of active users"]} numeric={[1, 2]} testId="feature-use" rows={areaRows} />
          <div className="mt-4">
            <Table head={["Feature", "People"]} numeric={[1]} rows={[
              ["Have a budget", num(o.features.budgets)], ["Have a goal", num(o.features.goals)], ["Have recurring transactions", num(o.features.recurring)],
              ["Imported a file (period)", num(o.features.imports)], ["Attached a receipt (period)", num(o.features.receipts)],
              ["Registered a device for push", num(o.features.push_devices)], ["Allow AI-worded insights", num(o.features.ai_insights_consent)],
              ["Allow anonymous statistics", num(o.features.analytics_consent)],
            ]} />
          </div>
        </Section>
        <Section title="Financial support" description="Counts only. People are invited in the app and choose whether to share a review with an advisor." testId="support">
          <Table head={["Measure", "People"]} numeric={[1]} rows={[
            ["May benefit from support (two or more open warning findings)", num(o.support.may_benefit)],
            ["Currently sharing a review with an advisor", num(o.support.active_grants)],
          ]} />
        </Section>
      </div>
    </>
  );
}
