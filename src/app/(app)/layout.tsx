import Link from "next/link";
import { requireProfile } from "@/lib/auth/dal";
import { getStaff } from "@/lib/auth/staff";
import { SignOutButton } from "@/components/offline/sign-out-button";
import { ActivityPing } from "./activity-ping";
import { OfflineSync } from "./offline-sync";
import { MainNav, MobileNav } from "./nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ profile, user }, staff] = await Promise.all([requireProfile(), getStaff()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-4 px-4 py-2">
          <Link href="/home" className="shrink-0 font-semibold tracking-tight">Finance <span className="text-accent">Intelligence</span></Link>
          <div className="min-w-0 flex-1"><MainNav /></div>
          {staff && <Link href="/admin" className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text">Admin</Link>}
          <SignOutButton title={`Signed in as ${profile.full_name}`} />
        </div>
      </header>
      <OfflineSync userId={user.id} />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:py-8">{children}</main>
      <MobileNav />
      <ActivityPing />
    </div>
  );
}
