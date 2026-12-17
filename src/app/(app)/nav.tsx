"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

const LINKS = [
  { href: "/home", label: "Home" },
  { href: "/transactions", label: "Transactions" },
  { href: "/budgets", label: "Budgets" },
  { href: "/goals", label: "Goals" },
  { href: "/insights", label: "Insights" },
  { href: "/settings/profile", label: "Settings" },
];
/** Desktop-only extra (on phones, Reports is reached from Insights and the dashboard). */
const DESKTOP_EXTRA = [{ href: "/reports", label: "Reports" }];

function isActive(pathname: string, href: string) {
  if (href === "/settings/profile") return pathname.startsWith("/settings");
  if (href === "/transactions") return pathname === href || pathname.startsWith("/transactions/");
  return pathname === href;
}

/** Bottom tab bar for phones; the header nav is hidden below the sm breakpoint. */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden">
      <ul className="grid grid-cols-6">
        {LINKS.map((l) => {
          const active = isActive(pathname, l.href);
          return (
            <li key={l.href}>
              <Link href={l.href} aria-current={active ? "page" : undefined} aria-label={l.label}
                className={cx("flex min-h-14 items-center justify-center px-0.5 text-center text-[11px] font-semibold leading-tight", active ? "text-accent" : "text-muted")}>
                {l.label === "Transactions" ? <><span className="min-[400px]:hidden">Activity</span><span className="hidden min-[400px]:inline">Transactions</span></> : l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function MainNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden gap-1 sm:flex">
      {[...LINKS.slice(0, 5), ...DESKTOP_EXTRA, ...LINKS.slice(5)].map((l) => {
        const active = isActive(pathname, l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={cx("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium", active ? "bg-accent-soft text-accent-strong dark:text-accent" : "text-muted hover:bg-surface-2 hover:text-text")}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

const SETTINGS = [
  { href: "/settings/profile", label: "Profile" },
  { href: "/settings/wallets", label: "Accounts" },
  { href: "/settings/categories", label: "Categories" },
  { href: "/settings/notifications", label: "Notifications" },
  { href: "/settings/security", label: "Security" },
  { href: "/settings/privacy", label: "Privacy and data" },
  { href: "/settings/advisory", label: "Financial review" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-1 overflow-x-auto md:flex-col">
      {SETTINGS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}
          className={cx("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium", pathname === l.href ? "bg-surface-2 text-text" : "text-muted hover:text-text")}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
