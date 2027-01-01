import { campaignKeys, cleanTouch, hasCampaign, hasClick, hasContact } from "./attribution";
import { clearForwardingNumber, setForwardingNumber } from "./phone-forwarding";

const phoneLabel = "k2zvCLyEzpQBEMbCnYkD";
export const preferenceKey = "sos_measurement_preference_v1";
type Preference = {choice: "yes" | "no"; until: number; token?: string; withdrawalProof?: string; withdrawn?: boolean; googleMeasurement?: boolean};

// The legacy choice is read-only. Never create an Accept or a journey token.
function savedChoice(): Preference | null | undefined {
  try {
    const raw = localStorage.getItem(preferenceKey);
    if (raw === null) return null;
    const p = JSON.parse(raw);
    if (p?.choice === "no") return p;
    if (p?.choice !== "yes" || !Number.isFinite(p.until) || typeof p.token !== "string" ||
        !/^[a-f0-9]{64}$/.test(p.token) || (p.googleMeasurement !== undefined && typeof p.googleMeasurement !== "boolean") ||
        (p.withdrawn !== undefined && typeof p.withdrawn !== "boolean")) return;
    return p;
  } catch { /* An unreadable preference might contain a refusal. */ }
}

export function readPreference() {
  const p = savedChoice();
  if (p?.choice === "no") return p;
  return p && p.until > Date.now() && !p.withdrawn && p.googleMeasurement !== false ? p : null;
}

function measurementEnabled() {
  const p = savedChoice();
  return p === null || (p?.choice === "yes" && !p.withdrawn && p.googleMeasurement !== false);
}

export function isMeasurementHost(host: string) {
  return host === "sosadmissions.com" || host === "www.sosadmissions.com";
}

// Tags can read both the document address and its referrer. Extra query keys
// alone are harmless. Check values, path, keys and fragments for contact data.
export function safeTagDocument(address = window.location.href) {
  try {
    for (const raw of [address, document.referrer]) {
      if (!raw) continue;
      const url = new URL(raw);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
          hasContact(url.hostname) || hasContact(url.pathname) || hasContact(url.hash)) return false;
      for (const [key, value] of url.searchParams) {
        if (hasContact(key)) return false;
        // Bare numbers can be phone numbers. Treat a campaign ID as such
        // only within a structured Google landing with an opaque click ID.
        if (key === "gad_campaignid" && /^\d{10,11}$/.test(value) &&
            url.searchParams.getAll(key).length === 1 &&
            /^[1-9]$/.test(url.searchParams.get("gad_source") ?? "") &&
            ["gclid", "wbraid", "gbraid"].some(name => {
              const click = url.searchParams.get(name) ?? "";
              return /^[A-Za-z0-9_-]{12,200}$/.test(click) && /[a-z]/i.test(click);
            })) continue;
        if (key === "gtm_debug" && /^\d{13}$/.test(value) && Math.abs(Date.now()-Number(value)) <= 86400000) continue;
        if (hasContact(value, key)) return false;
      }
    }
    return true;
  } catch { return false; }
}

type GoogleWindow = Window & {
  dataLayer: unknown[];
  gtag: (...args: unknown[]) => void;
};
let initialized = false;
let stopped = false;
let pending: Promise<void> = Promise.resolve();
let lastRecord = "";
let activeWrite: AbortController | undefined;

function saveCampaign() {
  const params = new URLSearchParams(window.location.search);
  const touch = cleanTouch({
    path: window.location.pathname, referrer: document.referrer,
    ...Object.fromEntries(campaignKeys.map(k => [k, params.get(k)])),
  });
  const {path, referrer, ...other} = touch;
  const record = {
    ...Object.fromEntries(campaignKeys.filter(k => other[k]).map(k => [k, other[k]])),
    referrer, landing_page: path,
  };
  const serialized = JSON.stringify(record);
  if (serialized === lastRecord) return;
  lastRecord = serialized;
  pending = pending.then(async () => {
    if (stopped || !measurementEnabled()) return;
    const prior = localStorage.getItem("sos_attribution_data");
    const age = Date.now() - Number(localStorage.getItem("sos_attribution_set"));
    const recent = age >= 0 && age < 90 * 86400000;
    // Keep the first campaign, even when it has only UTM tags. A distinct
    // paid click replaces it as a unit, without mixing two sources.
    let keepSource = false;
    if (recent && prior) {
      try {
        const first = cleanTouch(JSON.parse(prior));
        keepSource = hasClick(touch)
          ? Boolean((first.gclid && first.gclid === touch.gclid) ||
              (first.gbraid && first.gbraid === touch.gbraid) ||
              (first.wbraid && first.wbraid === touch.wbraid))
          : hasCampaign(first) || !hasCampaign(touch);
      } catch { /* Ignore an invalid local fallback. */ }
    }
    const reuse = recent && prior && keepSource;
    const pendingKey = "sos_attribution_pending";
    if (reuse && localStorage.getItem(pendingKey) !== prior) return;
    const payload = reuse ? prior : serialized;
    const send = Boolean(reuse || hasCampaign(touch) || referrer);
    if (!reuse) {
      // Keep the local fallback independent of the server acknowledgment.
      try {
        localStorage.setItem("sos_attribution_data", serialized);
        localStorage.setItem("sos_attribution_set", String(Date.now()));
        if (send) localStorage.setItem(pendingKey, serialized);
        else localStorage.removeItem(pendingKey);
      } catch { /* A full device can still receive the server cookie. */ }
    }
    if (send) {
      activeWrite = new AbortController();
      try {
        const signal = AbortSignal.any([activeWrite.signal, AbortSignal.timeout(5000)]);
        const response = await fetch("/api/attribution/", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: payload, signal, keepalive: true,
        });
        if (signal.aborted || stopped || !measurementEnabled()) return;
        if (!response.ok) throw new Error("Campaign unavailable");
        if (localStorage.getItem(pendingKey) === payload) localStorage.removeItem(pendingKey);
      } finally { activeWrite = undefined; }
    }
  }).catch(() => { lastRecord = ""; });
}

// A tag already loaded on a clean page can observe history changes before
// React rerenders. Pause both destinations synchronously, including fragments.
function guardNavigation(w: GoogleWindow) {
  function check(url: string) {
    if (stopped) return;
    if (safeTagDocument(url)) {
      if (nativeFormPath(new URL(url).pathname)) protectFormFields(w);
      return;
    }
    // Google retains the previous address as its next virtual referrer.
    // Do not resume in this document. A clean document starts independently.
    stopped = true;
    activeWrite?.abort();
    Object.assign(w, {
      "ga-disable-G-QKZ85G7M1L": true,
      "ga-disable-AW-824664390": true,
    });
    clearForwardingNumber();
  }
  const current = () => {
    check(w.location.href);
    // Search-only updates may carry a new campaign but are not route views.
    if (!stopped && measurementEnabled()) saveCampaign();
  };
  w.addEventListener?.("hashchange", current);
  w.addEventListener?.("popstate", current);
  w.addEventListener?.("pageshow", current);
  if (!w.history) return;
  for (const method of ["pushState", "replaceState"] as const) {
    const original = w.history[method];
    w.history[method] = function (...args: Parameters<History["pushState"]>) {
      if (args[2] != null) check(new URL(args[2], w.location.href).href);
      original.apply(this, args);
      current();
    };
  }
}

// If an older tab records a withdrawal, stop the active tag and phone swap.
// Saved refusals are honored even past the old prompt's 90-day lifetime.
function respectWithdrawal() {
  if (!initialized || stopped || measurementEnabled()) return;
  stopped = true;
  activeWrite?.abort();
  const w = window as unknown as GoogleWindow;
  Object.assign(w, { "ga-disable-G-QKZ85G7M1L": true, "ga-disable-AW-824664390": true });
  w.gtag("consent", "update", { ad_storage:"denied", analytics_storage:"denied", ad_user_data:"denied" });
  clearForwardingNumber();
}

// Restrict contact matching before the native form can be autofilled.
// This does not change the storage defaults or suppress the saved-form event.
const nativeFormPath = (path: string) => /^\/(?:newcustomer|onboarding)\/?$/i.test(path);
let protectedForm = false;
function protectFormFields(w: GoogleWindow, initial = false) {
  if (protectedForm) return;
  protectedForm = true;
  w.gtag("consent", initial ? "default" : "update", { ad_user_data: "denied" });
}

export function measurementQueue() {
  if (typeof window === "undefined" || !isMeasurementHost(window.location.hostname)) return;
  respectWithdrawal();
  if (stopped || !measurementEnabled() || !safeTagDocument()) return;
  const w = window as unknown as GoogleWindow;
  w.dataLayer ||= [];
  w.gtag ||= function () {
    // Google's command queue expects the arguments object.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  };
  if (!initialized) {
    initialized = true;
    if (nativeFormPath(w.location.pathname) ||
        document.querySelector?.('form[action="/api/native-forms/"]')) protectFormFields(w, true);
    guardNavigation(w);
    // Use the pre-December tag defaults for standard measurement. No generated
    // consent update, form matching, automatic contact collection or remarketing.
    w.gtag("set", "allow_enhanced_conversions", false);
    w.gtag("set", "allow_google_signals", false);
    let origin = "";
    if (document.referrer) origin = new URL(document.referrer).origin;
    w.gtag("set", "page_referrer", origin);
    w.gtag("set", "allow_ad_personalization_signals", false);
    window.addEventListener?.("storage", respectWithdrawal);
    window.addEventListener?.("pageshow", respectWithdrawal);
  }
  return w;
}

export function startMeasurement() {
  const w = measurementQueue();
  if (!w) return;
  saveCampaign();
  return w;
}

export function enablePhoneMeasurement(w: GoogleWindow) {
  w.gtag("config", "AW-824664390/" + phoneLabel, {
    phone_conversion_number: "(310) 951-4008",
    phone_conversion_callback: (formatted: string, dial: string) => {
      if (!stopped && measurementEnabled() && safeTagDocument()) setForwardingNumber(formatted, dial);
    },
  });
}

// The current intake publishes only a saved-form event. Storage defaults do
// not confer permission to share an applicant's contact fields.
export function publishFormMeasurement(
  consent: boolean,
  event: Record<string, unknown>,
  clearData?: () => void,
) {
  const w = measurementQueue();
  if (!w || consent) { clearData?.(); return; }
  w.dataLayer.push(event);
}
