"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { recordActivityAction } from "./activity";

/** Counts usage per area once per day per browser, for the admin feature-use figures. No content is sent. */
export function ActivityPing() {
  const pathname = usePathname();
  useEffect(() => {
    const area = pathname.split("/")[1] || "home";
    const day = new Date().toISOString().slice(0, 10);
    const key = `activity:${day}:${area}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage unavailable: still record; the server ignores repeats.
    }
    recordActivityAction(area).catch(() => undefined);
  }, [pathname]);
  return null;
}
