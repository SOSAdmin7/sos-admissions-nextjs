import { campaignKeys, cleanTouch } from "./attribution";

import { clearForwardingNumber, setForwardingNumber } from "./phone-forwarding";

const phoneLabel = "k2zvCLyEzpQBEMbCnYkD";
const phoneStorageKey = phoneLabel + ",3109514008";
export const preferenceKey = "sos_measurement_preference_v1";
export type Choice = "yes" | "no" | null;

// A failed persistent withdrawal can still survive a reload of this tab.
// This fallback is only ever a refusal. It cannot grant permission.
export function tabRefusal() {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const p = JSON.parse(sessionStorage.getItem(preferenceKey) || "null");
    if (p?.choice !== "no" || !Number.isFinite(p.until) || p.until <= Date.now()) return null;
    return p as { choice: "no"; until: number; token?: string; withdrawn?: boolean; googleMeasurement?: false };
  } catch { return null; }
}

export function readPreference(onUnavailable?: () => void, persistentOnly = false) {
  if (!persistentOnly) {
    const denied = tabRefusal();
    if (denied) return denied;
  }
  try {
    const p = JSON.parse(localStorage.getItem(preferenceKey) || "null");
    if (!p || !Number.isFinite(p.until) || p.until <= Date.now()) return null;
    if (p.choice !== "no" && !(p.choice === "yes" && /^[a-f0-9]{64}$/.test(p.token ?? ""))) return null;
    // Do not reuse a grant from storage that cannot be cleared. The reserved
    // probe is never populated and creates no browser identifier or record.
    if (p.choice === "yes") localStorage.removeItem(preferenceKey + ":removal-probe");
    return p as { choice: "yes" | "no"; until: number; token?: string; withdrawn?: boolean; googleMeasurement?: boolean };
  } catch { onUnavailable?.(); return null; }
}

export function isMeasurementHost(host: string) {
  return host === "sosadmissions.com" || host === "www.sosadmissions.com";
}

// Google tags can read the current document URL directly. Limit landing URLs
// and same-site referrers to known campaign and diagnostic parameters. The origin-only
// page_referrer override is best effort: Ads can still send referral context.
// Skip external referrals containing recognizable contact fields or values.
export function safeTagDocument() {
  try {
    const landing = new URL(window.location.href);
    for (const raw of [landing.href, document.referrer]) {
      if (!raw) continue;
      const url = new URL(raw);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return false;
      if (url.origin !== landing.origin && !isMeasurementHost(url.hostname)) {
        for (const [key, value] of url.searchParams) {
          const field = key.toLowerCase().replace(/[^a-z]/g, "");
          if (/mail|phone|mobile|name|address|contact|client|patient|applicant|password|token/.test(field)) return false;
          if (value.includes("@") || /(?:^|[^\d])\+?(?:\d[(). -]{0,4}){6,14}\d(?:$|[^\d])/.test(value)) return false;
        }
        continue;
      }
      if (url.hash && !/^#[a-z][a-z0-9_-]{0,79}$/i.test(url.hash)) return false;
      for (const [key, value] of url.searchParams) {
        // Tag Assistant adds a connection timestamp or a debug flag.
        // Keep these outside attribution and validate all other fields as usual.
        if (key === "gtm_debug") {
          if (url.searchParams.getAll(key).length !== 1 || !/^\d{13}$/.test(value) ||
              Math.abs(Number(value) - Date.now()) > 86_400_000) return false;
        } else if (key === "_dbg") {
          if (url.searchParams.getAll(key).length !== 1 || value !== "1") return false;
        } else if (key === "gad_source" || key === "gad_campaignid") {
          if (!/^\d{1,24}$/.test(value)) return false;
        } else if (key === "gclsrc") {
          if (!/^[a-z.]{1,24}$/i.test(value)) return false;
        } else {
          if (!campaignKeys.some(k => k === key)) return false;
          const format = key.startsWith("utm_") ? /^[a-z0-9_.~ -]{1,200}$/i : /^[a-z0-9_.~-]{1,200}$/i;
          if (!format.test(value)) return false;
        }
      }
    }
    return true;
  } catch { return false; }
}

type GoogleWindow = Window & {
  dataLayer: unknown[];
  gtag: (...args: unknown[]) => void;
};
let endFormGrant: (() => void) | undefined;
let initialized = false;
let storageGranted = false;
let attributionState: boolean | undefined;
let pendingAttribution = Promise.resolve();
let attributionGeneration = 0;
let acknowledgedRemoval = -1;
let storageSweeps: ReturnType<typeof setTimeout>[] = [];
let removalRetry: ReturnType<typeof setTimeout> | undefined;

function removeAttributionCookie(generation: number, attempt = 1) {
  pendingAttribution = pendingAttribution.then(async () => {
    if (generation !== attributionGeneration || acknowledgedRemoval === generation) return;
    try {
      const response = await fetch("/api/attribution/", {
        method: "DELETE", keepalive: true, signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        acknowledgedRemoval = generation;
        return;
      }
    } catch { /* A network failure still needs a retry. */ }
    if (generation === attributionGeneration && attempt < 3) {
      removalRetry = setTimeout(() => removeAttributionCookie(generation, attempt + 1), attempt * 1000);
    }
  });
}

function cleanMeasurementStorage() {
  let cookies = "";
  try { cookies = document.cookie; } catch { /* Cookies can be blocked. */ }
  for (const entry of cookies.split(";")) {
    const name = entry.split("=")[0].trim();
    if (!/^(_ga(?:_[A-Za-z0-9]+)?|_gcl_[a-zA-Z0-9_]+|_gac_[A-Za-z0-9_-]+|FPAU|FPGCL[A-Z]+)$/.test(name)) continue;
    for (const domain of ["", "; Domain=sosadmissions.com"]) {
      try { document.cookie = name + "=; Max-Age=0; Path=/; Secure; SameSite=Lax" + domain; } catch { /* Cookies can be blocked. */ }
    }
  }
  try {
    for (const key of ["sos_attribution_set", "sos_attribution_data", "_gcl_ls", phoneStorageKey, phoneStorageKey + "_expiresAt"]) localStorage.removeItem(key);
  } catch { /* The browser can disable storage. */ }
}

function syncAttribution(granted: boolean) {
  if (attributionState === granted) return;
  attributionState = granted;
  const generation = ++attributionGeneration;
  clearTimeout(removalRetry);
  for (const timer of storageSweeps) clearTimeout(timer);
  storageSweeps = [];
  if (!granted) {
    cleanMeasurementStorage();
    // An already-started tag can finish writing cookies after a rapid withdrawal.
    storageSweeps = [250, 1000, 5000].map(delay => setTimeout(() => {
      if (generation === attributionGeneration && !storageGranted) cleanMeasurementStorage();
    }, delay));
    removeAttributionCookie(generation);
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const touch = cleanTouch({
    path: window.location.pathname, referrer: document.referrer,
    ...Object.fromEntries(campaignKeys.map(k => [k, params.get(k)])),
  });
  const attribution = {
    utm_source: touch.utm_source || "", utm_medium: touch.utm_medium || "",
    utm_campaign: touch.utm_campaign || "", utm_content: touch.utm_content || "",
    utm_term: touch.utm_term || "", referrer: touch.referrer, landing_page: touch.path,
  };
  // Serialize cookie writes with deletions, including a withdrawal that
  // arrives while a previously authorized write is still in flight.
  pendingAttribution = pendingAttribution.then(async () => {
    if (generation !== attributionGeneration) return;
    if (localStorage.getItem("sos_attribution_set")) return;
    localStorage.setItem("sos_attribution_data", JSON.stringify(attribution));
    if (touch.utm_source || touch.utm_medium || touch.utm_campaign || touch.referrer) {
      const response = await fetch("/api/attribution/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...attribution, consent: true }), signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return;
    }
    if (generation === attributionGeneration) localStorage.setItem("sos_attribution_set", String(Date.now()));
  }).catch(() => {});
}

export function measurementQueue() {
  if (typeof window === "undefined" || !isMeasurementHost(window.location.hostname)) return;
  const w = window as unknown as GoogleWindow;
  w.dataLayer ||= [];
  w.gtag ||= function () {
    // Google distinguishes gtag commands by their arguments object.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  };
  if (!initialized) {
    initialized = true;
    w.gtag("consent", "default", {
      analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
    });
    w.gtag("set", "ads_data_redaction", true);
    w.gtag("set", "url_passthrough", false);
    let referrerOrigin = "";
    try { if (document.referrer) referrerOrigin = new URL(document.referrer).origin; } catch { /* Unknown referrer. */ }
    w.gtag("set", "page_referrer", referrerOrigin);
    const preference = readPreference();
    applyMeasurementStorage(preference?.choice === "yes" && preference.googleMeasurement === true);
  }
  return w;
}

export function applyMeasurementStorage(granted: boolean) {
  const w = measurementQueue();
  if (!w) return;
  const changed = storageGranted !== granted;
  storageGranted = granted;
  if (!granted) endFormGrant?.();
  if (changed) {
    const value = granted ? "granted" : "denied";
    w.gtag("consent", "update", { ad_storage: value, analytics_storage: value, ad_user_data: value });
    // Google's call forwarding library uses its own persistent cache.
    if (granted && safeTagDocument()) {
      w.gtag("config", "AW-824664390/" + phoneLabel, {
        phone_conversion_number: "(310) 951-4008",
        phone_conversion_callback: (formatted: string, dial: string) => {
          if (storageGranted) setForwardingNumber(formatted, dial);
        },
      });
    } else {
      clearForwardingNumber();
    }
  }
  syncAttribution(granted);
}

// GTM can hash contact data asynchronously. Close the grant when it finishes,
// when the visitor withdraws or leaves the form, or when its event times out.
export function publishFormMeasurement(
  consent: boolean,
  event: Record<string, unknown>,
  clearData?: () => void,
) {
  endFormGrant?.();
  if (!safeTagDocument()) { clearData?.(); return; }
  const w = measurementQueue();
  if (!w) { clearData?.(); return; }
  if (!consent) { w.dataLayer.push(event); return; }

  const finish = () => {
    if (endFormGrant !== finish) return;
    endFormGrant = undefined;
    clearTimeout(timer);
    clearData?.();
    w.gtag("consent", "update", { ad_user_data: storageGranted ? "granted" : "denied" });
  };
  const timer = setTimeout(finish, 1500);
  endFormGrant = finish;
  try {
    w.gtag("consent", "update", { ad_user_data: "granted" });
    w.dataLayer.push({ ...event, eventCallback: (...args: unknown[]) => {
      finish();
      if (typeof event.eventCallback === "function") event.eventCallback(...args);
    } });
  } catch (error) { finish(); throw error; }
  return finish;
}
