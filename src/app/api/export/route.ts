import { NextResponse } from "next/server";
import { allow } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

/** Exports everything the signed-in user owns. RLS guarantees only their rows are returned. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!(await allow("exportData", userId))) return NextResponse.json({ error: "Too many exports. Try again later." }, { status: 429, headers: { "Retry-After": "3600" } });

  const [profile, workspaces, wallets, categories, goals, notifications, consents, audit,
    transactions, tags, transactionTags, attachments, recurring, imports, budgets, contributions, alerts, insights,
    deliveries, devices, grants, notes, requests] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("workspaces").select("id, kind, name, base_currency, created_at"),
    supabase.from("wallets").select("*"),
    supabase.from("categories").select("*"),
    supabase.from("goals").select("*"),
    supabase.from("notification_preferences").select("*"),
    supabase.from("consents").select("purpose, version, granted, recorded_at").order("recorded_at"),
    supabase.from("audit_log").select("occurred_at, action, actor_role").order("occurred_at"),
    supabase.from("transactions").select("*").order("occurred_on").limit(100000),
    supabase.from("tags").select("*"),
    supabase.from("transaction_tags").select("*").limit(100000),
    supabase.from("attachments").select("id, transaction_id, file_name, mime_type, size_bytes, created_at"),
    supabase.from("recurring_rules").select("*"),
    supabase.from("import_batches").select("*"),
    supabase.from("budgets").select("*"),
    supabase.from("goal_contributions").select("*"),
    supabase.from("alerts").select("*").order("created_at"),
    supabase.from("insights").select("code, confidence, period_key, facts, narrative, narrative_source, status, feedback, created_at"),
    supabase.from("notifications").select("type, channel, status, reason, title, created_at").order("created_at"),
    supabase.from("push_subscriptions").select("user_agent, created_at, last_success_at"),
    supabase.from("advisory_grants").select("purpose, scope, message, granted_at, expires_at, revoked_at"),
    supabase.from("advisory_notes").select("body, created_at"),
    supabase.from("data_requests").select("type, status, requested_at, completed_at"),
  ]);
  if (!profile.data) return NextResponse.json({ error: "Verify your sign-in first" }, { status: 403 });

  await supabase.from("data_requests").insert({ user_id: userId, type: "export", status: "completed", completed_at: new Date().toISOString() });
  await supabase.rpc("log_user_event", { event: "data.exported", details: {} });

  const body = {
    exported_at: new Date().toISOString(),
    format_version: 2,
    note: "Amounts ending in _minor are in minor units of their currency (for NGN, kobo: divide by 100).",
    email: claims!.claims.email ?? null,
    profile: profile.data,
    workspaces: workspaces.data ?? [],
    wallets: wallets.data ?? [],
    categories: categories.data ?? [],
    goals: goals.data ?? [],
    notification_preferences: notifications.data ?? [],
    consents: consents.data ?? [],
    activity: audit.data ?? [],
    transactions: transactions.data ?? [],
    tags: tags.data ?? [],
    transaction_tags: transactionTags.data ?? [],
    receipts: { note: "Receipt files can be downloaded from each transaction.", files: attachments.data ?? [] },
    recurring_rules: recurring.data ?? [],
    imports: imports.data ?? [],
    budgets: budgets.data ?? [],
    goal_contributions: contributions.data ?? [],
    alerts: alerts.data ?? [],
    insights: insights.data ?? [],
    notifications_sent: deliveries.data ?? [],
    push_devices: devices.data ?? [],
    advisory_permissions: grants.data ?? [],
    advisory_notes: notes.data ?? [],
    data_requests: requests.data ?? [],
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-finance-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
