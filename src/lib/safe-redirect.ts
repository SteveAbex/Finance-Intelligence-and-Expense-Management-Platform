/** Only allow same-site relative paths as post-login destinations (prevents open redirects). */
export function safeNextPath(next: unknown, fallback = "/home"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\r\n\t]/.test(next) || next.includes("://")) return fallback;
  if (next.startsWith("/auth/") || next === "/sign-in" || next === "/sign-up") return fallback;
  return next;
}
