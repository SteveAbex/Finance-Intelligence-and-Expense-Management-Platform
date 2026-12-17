"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { removePushSubscriptionAction, savePushSubscriptionAction } from "./actions";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "not_configured" | "denied" | "off" | "on";

/** Turns push notifications on or off for this browser (other devices are unaffected). */
export function PushToggle({ vapidKey }: { vapidKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      if (!vapidKey) return setState("not_configured");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [vapidKey]);

  async function enable() {
    setBusy(true);
    setMessage("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey!) });
      const { ok } = await savePushSubscriptionAction(sub.toJSON(), navigator.userAgent);
      setState(ok ? "on" : "off");
      setMessage(ok ? "Push notifications are on for this device." : "We could not save this device. Try again.");
    } catch {
      setMessage("This browser could not turn on push notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscriptionAction(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
    setMessage("Push notifications are off for this device.");
    setBusy(false);
  }

  const text: Record<State, string> = {
    loading: "Checking this device…",
    unsupported: "This browser does not support push notifications. On iPhone, add the app to your Home Screen first.",
    not_configured: "Push notifications are not set up on this server yet.",
    denied: "Notifications are blocked for this site in your browser settings.",
    off: "Push notifications are off for this device.",
    on: "Push notifications are on for this device.",
  };
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="push-toggle">
      <p className="text-sm text-muted" role="status">{message || text[state]}</p>
      {state === "off" && <Button type="button" variant="secondary" disabled={busy} onClick={enable}>Turn on for this device</Button>}
      {state === "on" && <Button type="button" variant="ghost" disabled={busy} onClick={disable}>Turn off</Button>}
    </div>
  );
}
