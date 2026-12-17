import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens a receipt through a short-lived signed URL, after RLS confirms the caller can see it. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/receipts/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return new NextResponse("Unauthorized", { status: 401 });
  const { data: att } = await supabase.from("attachments").select("storage_path, file_name").eq("id", id).maybeSingle();
  if (!att) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await supabase.storage.from("receipts").createSignedUrl(att.storage_path, 60, { download: att.file_name });
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  const res = NextResponse.redirect(data.signedUrl, 303);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
