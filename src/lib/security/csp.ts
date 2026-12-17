/**
 * Content Security Policy with a fresh nonce per request. Scripts run only if they carry the nonce
 * (Next.js adds it to its own scripts) or are loaded by such a script ('strict-dynamic'); no inline
 * event handlers or injected <script> tags can run. Styles allow inline because chart libraries and
 * Next.js set style attributes; styles cannot run code.
 */
export function buildCsp(nonce: string, opts: { dev: boolean; supabaseUrl: string; https?: boolean }) {
  const supabase = opts.supabaseUrl.replace(/\/$/, "");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${supabase ? ` ${supabase} ${supabase.replace(/^http/, "ws")}` : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(opts.https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** 128 random bits, base64. */
export function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
