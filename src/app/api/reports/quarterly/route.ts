import { NextResponse, type NextRequest } from "next/server";
import { loadQuarterlyAssessment } from "@/lib/ledger/reports";
import { PRODUCT_NAME } from "@/lib/notify/channels";
import { quarterlyPdf, quarterlyXlsx } from "@/lib/reports/quarterly-files";
import { allow } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const fmtDate = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Downloads the signed-in user's quarterly report as PDF or Excel. Only the caller's own data is read. */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return new NextResponse("Unauthorized", { status: 401 });
  if (!(await allow("reportDownload", data.claims.sub))) return new NextResponse("Too many downloads. Try again later.", { status: 429, headers: { "Retry-After": "3600" } });
  const q = req.nextUrl.searchParams.get("q") ?? undefined;
  if (q !== undefined && !/^(?:FY)?\d{4}-Q[1-4]$/.test(q)) return new NextResponse("Invalid quarter", { status: 400 });
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const { assessment, quarter, previous, fmt, currencyCode } = await loadQuarterlyAssessment(q);
  const report = {
    assessment, label: quarter.label.replace("-", " "), previousLabel: previous.label.replace("-", " "), period: `${fmtDate(quarter.start)} to ${fmtDate(quarter.end)}`,
    generated: fmtDate(new Date().toISOString().slice(0, 10)), product: PRODUCT_NAME, fmt, currencyCode,
  };
  const name = `quarterly-report-${quarter.label}`;
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
  if (format === "xlsx") {
    return new NextResponse(new Uint8Array(await quarterlyXlsx(report)), { headers: { ...headers, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}.xlsx"` } });
  }
  return new NextResponse(new Uint8Array(await quarterlyPdf(report)), { headers: { ...headers, "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"` } });
}
