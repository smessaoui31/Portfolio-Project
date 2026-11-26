const ORIGIN = "http://ofrero.invalid";

/**
 * Where to go after sign-in: an internal path only. The path is parsed the way the browser
 * will parse it (tabs and newlines dropped, backslashes read as slashes), then kept only if
 * it stays on this site.
 */
export function safeNext(next: string | null, fallback = "/compte"): string {
  if (!next || !next.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== ORIGIN) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
