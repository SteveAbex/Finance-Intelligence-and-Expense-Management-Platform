"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function AdminNav({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto">
      {links.map((l) => {
        const active = l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href);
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
