// Which orders this device has already welcomed with the oven intro. The server reads it to
// render the intro (or not) from the first paint; the browser adds to it when the intro starts.

export const OVEN_INTRO_COOKIE = "ofrero_four";
export const OVEN_INTRO_KEEP = 10;
export const OVEN_INTRO_MAX_AGE = 2_592_000; // 30 days, in seconds

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/** Tracking tokens in the cookie value, oldest first; anything malformed is dropped. */
export function parseSeenTokens(value: string | undefined): string[] {
  const tokens: string[] = [];
  for (const part of (value ?? "").split(".")) {
    if (!TOKEN.test(part)) continue;
    const at = tokens.indexOf(part);
    if (at !== -1) tokens.splice(at, 1);
    tokens.push(part);
  }
  return tokens.slice(-OVEN_INTRO_KEEP);
}

/** The cookie value once `token` is added: no duplicate, newest last, at most OVEN_INTRO_KEEP. */
export function addSeenToken(value: string | undefined, token: string): string {
  return parseSeenTokens(`${value ?? ""}.${token}`).join(".");
}
