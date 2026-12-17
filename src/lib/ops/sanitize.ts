/** Keeps only the path, with ids replaced, so no personal data or query string is stored. */
export function sanitizeRoute(path: string | undefined | null): string | null {
  if (!path) return null;
  const clean = path.split("?")[0].split("#")[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]")
    .replace(/\/\d+(?=\/|$)/g, "/[n]");
  return clean.slice(0, 200);
}

export function errorRow(source: "server" | "cron" | "notification", route: string | null | undefined, error: unknown) {
  const e = error as { name?: unknown; digest?: unknown } | null;
  return {
    source,
    route: sanitizeRoute(route),
    error_name: (typeof e?.name === "string" ? e.name : "Error").slice(0, 100),
    digest: typeof e?.digest === "string" ? e.digest.slice(0, 100) : null,
  };
}
