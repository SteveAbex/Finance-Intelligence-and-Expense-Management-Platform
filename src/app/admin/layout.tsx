import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStaff, ROLE_AREAS, ROLE_LABEL } from "@/lib/auth/staff";
import { AdminNav } from "./nav";

export const metadata: Metadata = { title: { template: "%s · Admin", default: "Admin" }, robots: { index: false, follow: false } };

const AREA_LINKS = {
  overview: { href: "/admin", label: "Platform" },
  behaviour: { href: "/admin/behaviour", label: "Spending patterns" },
  recommendations: { href: "/admin/recommendations", label: "Recommendations" },
  advisory: { href: "/admin/advisory", label: "Advisory reviews" },
  staff: { href: "/admin/staff", label: "Staff" },
  audit: { href: "/admin/audit", label: "Audit log" },
} as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  if (!staff) notFound();
  const links = ROLE_AREAS[staff.role].map((a) => AREA_LINKS[a]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <Link href={links[0]?.href ?? "/admin"} className="shrink-0 font-semibold tracking-tight">Finance <span className="text-accent">Admin</span></Link>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">{ROLE_LABEL[staff.role]}</span>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/home" className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text">Back to app</Link>
            <form action="/auth/sign-out" method="post"><button className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text">Sign out</button></form>
          </div>
        </div>
        {staff.mfaOk && <div className="mx-auto w-full max-w-6xl px-4 pb-2"><AdminNav links={[...links]} /></div>}
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
