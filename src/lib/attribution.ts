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
