"use client";

import { useActionState } from "react";
import { Alert, Input } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { NOTIFICATION_TYPES } from "@/lib/reference";
import { saveNotificationsAction } from "./actions";

type Pref = { type: string; enabled: boolean; channels: string[]; send_at: string | null };
const SCHEDULED = new Set(["daily_summary", "weekly_summary", "monthly_summary", "upcoming_recurring", "quarterly_report"]);

export function NotificationsForm({ prefs }: { prefs: Pref[] }) {
  const [state, action] = useActionState(saveNotificationsAction, initialState);
  const byType = new Map(prefs.map((p) => [p.type, p]));
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
      <div className="divide-y divide-border rounded-lg border border-border">
        {NOTIFICATION_TYPES.map((n) => {
          const p = byType.get(n.value);
          return (
            <fieldset key={n.value} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
              <legend className="sr-only">{n.label}</legend>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" name={`${n.value}.enabled`} defaultChecked={p?.enabled} className="size-4" />
                {n.label}
              </label>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" name={`${n.value}.channels`} value="email" defaultChecked={p?.channels.includes("email")} className="size-4" /> Email
              </label>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" name={`${n.value}.channels`} value="push" defaultChecked={p?.channels.includes("push")} className="size-4" /> Push
              </label>
              {SCHEDULED.has(n.value) ? (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <span>at</span>
                  <Input type="time" name={`${n.value}.sendAt`} defaultValue={p?.send_at?.slice(0, 5) ?? ""} className="w-32" aria-label={`${n.label} time`} />
                </label>
              ) : <span />}
            </fieldset>
          );
        })}
      </div>
      <p className="text-xs text-muted">In-app notifications are always on for enabled types. Times use your profile time zone.</p>
      <div><SubmitButton>Save notification settings</SubmitButton></div>
    </form>
  );
}
