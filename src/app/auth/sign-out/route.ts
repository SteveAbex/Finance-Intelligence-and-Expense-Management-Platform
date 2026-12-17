import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";

/** POST only, so a cross-site link or image cannot sign the user out. */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const everywhere = form.get("scope") === "global";
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) {
    await supabase.rpc("log_user_event", { event: everywhere ? "auth.signed_out_everywhere" : "auth.signed_out", details: {} });
    await supabase.auth.signOut({ scope: everywhere ? "global" : "local" });
  }
  const path = everywhere ? "/sign-in?notice=signed-out-everywhere" : "/sign-in?notice=signed-out";
  return NextResponse.redirect(new URL(path, publicEnv().NEXT_PUBLIC_SITE_URL), { status: 303 });
}
