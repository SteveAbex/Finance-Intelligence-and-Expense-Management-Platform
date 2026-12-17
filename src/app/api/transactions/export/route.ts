import { NextResponse, type NextRequest } from "next/server";
import { minorToDecimal, sanitizeCell, toCsv } from "@/lib/domain/export";
import { TRANSACTION_KINDS } from "@/lib/domain/transactions";
import { allow } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { isRealDate } from "@/lib/validation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROWS = 20000;

const HEADER = [
  "Date", "Type", "Description", "Category", "From account", "To account", "Amount", "Currency",
  "From account amount", "To account amount", "Value in base currency", "Base currency", "Exchange rate", "Rate source",
  "Interest", "Payment method", "Essential", "Fixed", "Emergency", "Tags", "Notes", "Status",
];

/** Exports the caller's transactions (with the list page's filters) as CSV or Excel. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });
  if (!(await allow("exportTransactions", userId))) return new NextResponse("Too many exports. Try again later.", { status: 429, headers: { "Retry-After": "3600" } });
  const { data: ws } = await supabase.from("workspaces").select("id").eq("created_by", userId).eq("kind", "personal").maybeSingle();
  if (!ws) return new NextResponse("Not found", { status: 404 });

  const [{ data: currencies }, { data: wallets }, { data: categories }, { data: tags }] = await Promise.all([
    supabase.from("currencies").select("code, minor_units"),
    supabase.from("wallets").select("id, name, currency").eq("workspace_id", ws.id),
    supabase.from("categories").select("id, name, parent_id").eq("workspace_id", ws.id),
    supabase.from("tags").select("id, name").eq("workspace_id", ws.id),
  ]);

  let query = supabase.from("transactions").select("*").eq("workspace_id", ws.id).is("deleted_at", null);
  const q = (sp.get("q") ?? "").slice(0, 80).replace(/[,()%*\\_.:"']/g, " ").trim();
  if (q) query = query.or(`description.ilike.%${q}%,notes.ilike.%${q}%`);
  const kind = sp.get("kind") ?? "";
  if (TRANSACTION_KINDS.some((k) => k.value === kind)) query = query.eq("kind", kind);
  const wallet = sp.get("wallet") ?? "";
  if (UUID.test(wallet)) query = query.or(`from_wallet_id.eq.${wallet},to_wallet_id.eq.${wallet}`);
  const category = sp.get("category") ?? "";
  if (UUID.test(category)) query = query.in("category_id", [category, ...(categories ?? []).filter((c) => c.parent_id === category).map((c) => c.id)]);
  const tag = sp.get("tag") ?? "";
  if (UUID.test(tag)) {
    const { data: tagged } = await supabase.from("transaction_tags").select("transaction_id").eq("tag_id", tag).limit(MAX_ROWS);
    query = query.in("id", (tagged ?? []).map((t) => t.transaction_id).concat(["00000000-0000-0000-0000-000000000000"]));
  }
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (isRealDate(from)) query = query.gte("occurred_on", from);
  if (isRealDate(to)) query = query.lte("occurred_on", to);

  // PostgREST caps a response at 1,000 rows by default, so read in pages.
  const rows: NonNullable<Awaited<typeof query>["data"]> = [];
  for (let start = 0; start < MAX_ROWS; start += 1000) {
    const { data, error } = await query.order("occurred_on", { ascending: true }).order("created_at", { ascending: true }).range(start, start + 999);
    if (error) return new NextResponse("Export failed", { status: 500 });
    rows.push(...data);
    if (data.length < 1000) break;
  }

  const ids = rows.map((r) => r.id);
  const tagLinks: { transaction_id: string; tag_id: string }[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await supabase.from("transaction_tags").select("transaction_id, tag_id").in("transaction_id", ids.slice(i, i + 300));
    tagLinks.push(...(data ?? []));
  }
  const units = new Map((currencies ?? []).map((c) => [c.code, c.minor_units]));
  const walletMap = new Map((wallets ?? []).map((w) => [w.id, w]));
  const catMap = new Map((categories ?? []).map((c) => [c.id, c]));
  const tagName = new Map((tags ?? []).map((t) => [t.id, t.name]));
  const tagsFor = new Map<string, string[]>();
  for (const l of tagLinks) tagsFor.set(l.transaction_id, [...(tagsFor.get(l.transaction_id) ?? []), tagName.get(l.tag_id) ?? ""]);
  const kindLabel = new Map<string, string>(TRANSACTION_KINDS.map((k) => [k.value, k.label]));
  const dec = (minor: number | null, code: string | undefined) => (minor === null || !code ? "" : minorToDecimal(minor, units.get(code) ?? 2));
  const yn = (b: boolean | null) => (b === null ? "" : b ? "Yes" : "No");

  const data = rows.map((t) => {
    const fw = t.from_wallet_id ? walletMap.get(t.from_wallet_id) : undefined;
    const tw = t.to_wallet_id ? walletMap.get(t.to_wallet_id) : undefined;
    const cat = t.category_id ? catMap.get(t.category_id) : undefined;
    const parent = cat?.parent_id ? catMap.get(cat.parent_id) : undefined;
    return [
      t.occurred_on, kindLabel.get(t.kind) ?? t.kind, t.description, cat ? (parent ? `${parent.name} › ${cat.name}` : cat.name) : "",
      fw?.name ?? "", tw?.name ?? "", dec(t.original_amount_minor, t.original_currency), t.original_currency,
      dec(t.from_amount_minor, fw?.currency), dec(t.to_amount_minor, tw?.currency), dec(t.base_amount_minor, t.base_currency), t.base_currency,
      String(t.fx_rate), t.fx_rate_source, dec(t.interest_minor, fw?.currency), t.payment_method ?? "",
      yn(t.is_essential), yn(t.is_fixed), t.is_emergency ? "Yes" : "No", (tagsFor.get(t.id) ?? []).join(", "), t.notes ?? "", t.status,
    ];
  });

  // Exports leave the platform, so they are recorded in the audit trail.
  await supabase.rpc("log_user_event", { event: "data.exported", details: { kind: "transactions", format, rows: rows.length } });

  const stamp = new Date().toISOString().slice(0, 10);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (format === "csv") {
    // UTF-8 BOM so Excel shows ₦ and other symbols correctly.
    return new NextResponse("\uFEFF" + toCsv(HEADER, data), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="transactions-${stamp}.csv"` },
    });
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Transactions");
  sheet.addRow(HEADER).font = { bold: true };
  const numericCols = new Set([6, 8, 9, 10, 14]);
  for (const r of data) {
    sheet.addRow(r.map((v, i) => (numericCols.has(i) && v !== "" ? Number(v) : sanitizeCell(String(v)))));
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.columns.forEach((c) => { c.width = 16; });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, {
    headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="transactions-${stamp}.xlsx"` },
  });
}

