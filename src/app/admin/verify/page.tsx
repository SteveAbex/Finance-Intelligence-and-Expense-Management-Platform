import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getStaff } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Verification required" };

export default async function VerifyPage() {
  const staff = await getStaff();
  if (!staff) notFound();
  if (staff.mfaOk) redirect(staff.role === "support_advisor" ? "/admin/advisory" : "/admin");
  return (
    <section className="mx-auto max-w-lg rounded-xl border border-border bg-surface p-6">
      <h1 className="text-lg font-semibold">Two-step verification required</h1>
      <p className="mt-2 text-sm text-muted">Staff must use two-step verification to open the admin area. Turn it on in your security settings, then come back.</p>
      <Link href="/settings/security" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-strong dark:text-black">Open security settings</Link>
    </section>
  );
}
