/** Only campaign labels and opaque ad IDs. Never accept arbitrary URL/query data. */
export const ATTRIBUTION_DAYS = 90;
export const campaignKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid"] as const;
export type Touch = Partial<Record<typeof campaignKeys[number], string>> & { path: string; referrer: string; at: string };
export function cleanTouch(value: unknown, now = new Date()): Touch {
  const data = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const out: Touch = { path: "/", referrer: "", at: now.toISOString() };
  // Do not store queries, fragments, userinfo or arbitrary text embedded in URLs.
  if (typeof data.path === "string" && /^\/[a-z0-9/_-]{0,180}$/i.test(data.path)) out.path = data.path;
  if (typeof data.referrer === "string") {
    try { const u = new URL(data.referrer); if (["https:", "http:"].includes(u.protocol)) out.referrer = u.hostname.slice(0,253); } catch { /* Unknown referral. */ }
  }
  for (const key of campaignKeys) {
    const v = data[key];
    if (typeof v === "string" && /^[a-zA-Z0-9_.~+ -]{1,200}$/.test(v)) out[key] = v;
  }
  return out;
}
export const hasCampaign = (t: Touch) => campaignKeys.some(k => Boolean(t[k]));
export const hasClick = (t: Touch) => Boolean(t.gclid || t.gbraid || t.wbraid);

// Inspect encoded and nested query values too. Avoid treating an unbroken
// alphanumeric click identifier containing a run of digits as a phone number.
export function hasContact(input: string, field = "") {
  const opaque = /^(?:gclid|gbraid|wbraid|fbclid|_gl|msclkid)$/i.test(field);
  let text = input;
  for (let i = 0; i < 5; i++) {
    text = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
    // Calendar dates and school years in paths, campaign labels and parameters
    // are not telephone numbers. Leave surrounding text available for checks.
    const numeric = /(?:phone|tel|call|cell|sms|fax|mobile)/i.test(field) ? text : text.replace(
      /(^|[^\d])(?:(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|[12]\d|3[01])[-/.](?:19|20)\d{2})(?!\d)/gu,
      "$1date",
    ).replace(
      /(^|[^\d])(?:19|20)\d{2}[\p{Pd}\s_/.\u2212]+(?:19|20)\d{2}(?!\d)/gu,
      "$1years",
    ).replace(
      /(^|[^\d])(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)/gu,
      "$1date",
    );
    // A phone extension can follow the last digit with no separator.
    const contact = numeric.replace(/(\p{Nd})(?:x|ext(?:ension)?)\.?\s*[:#=]?\s*(?=\p{Nd})/giu, "$1 ");
    // Also catch labels adjacent to numbers, except inside opaque click IDs.
    if ((!opaque || /(?:phone|tel|call|cell|sms|fax|mobile)\W*\d/i.test(contact)) &&
        /(?:\p{Nd}[^\p{L}\p{N}]*){6}\p{Nd}/u.test(contact)) return true;
    // Separators include Unicode punctuation and mathematical signs.
    if (/\S@[^\s@/?#&=]/u.test(text) ||
        /(?:^|[^a-z\p{Nd}])(?:\p{Nd}[^\p{L}\p{N}]*){6,14}\p{Nd}(?![a-z\p{Nd}])/iu.test(contact)) return true;
    if (!/%[0-9a-f]{2}/i.test(text)) return false;
    try { text = decodeURIComponent(text.replace(/%(?![0-9a-f]{2})/gi, "%25")); }
    catch { return true; }
  }
  return true;
}
