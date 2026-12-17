import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Exports everything the signed-in user owns. RLS guarantees only their rows are returned. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const [profile, workspaces, wallets, categories, goals, notifications, consents, audit] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("workspaces").select("id, kind, name, base_currency, created_at"),
    supabase.from("wallets").select("*"),
    supabase.from("categories").select("*"),
    supabase.from("goals").select("*"),
    supabase.from("notification_preferences").select("*"),
    supabase.from("consents").select("purpose, version, granted, recorded_at").order("recorded_at"),
    supabase.from("audit_log").select("occurred_at, action, actor_role").order("occurred_at"),
  ]);
  if (!profile.data) return NextResponse.json({ error: "Verify your sign-in first" }, { status: 403 });

  await supabase.from("data_requests").insert({ user_id: userId, type: "export", status: "completed", completed_at: new Date().toISOString() });
  await supabase.rpc("log_user_event", { event: "data.exported", details: {} });

  const body = {
    exported_at: new Date().toISOString(),
    format_version: 1,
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
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-finance-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
