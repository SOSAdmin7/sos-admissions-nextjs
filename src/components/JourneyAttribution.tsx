"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { setJourneyPending } from "@/lib/journey-client";
import { campaignKeys } from "@/lib/attribution";
import { applyMeasurementStorage, preferenceKey as key, readPreference, tabRefusal, type Choice } from "@/lib/measurement-consent";
const storedChoice = () => readPreference()?.choice ?? null;
type Preference = ReturnType<typeof readPreference>;

// Serialize this site's preference writes across tabs. No network operations
// happen inside the lock. Only refusals are allowed without a lock.
async function withPreferenceLock(write: (locked: boolean) => void) {
  let started = false;
  try {
    if (typeof navigator !== "undefined" && navigator.locks?.request) {
      await navigator.locks.request(key, () => { started = true; write(true); });
      return;
    }
  } catch (error) {
    if (started) throw error;
    // Restricted storage can make the Web Locks API unavailable as well.
  }
  write(false);
}

function sameChoice(a: Preference, b: Preference) {
  return a?.choice === b?.choice && a?.until === b?.until &&
    a?.token === b?.token && a?.googleMeasurement === b?.googleMeasurement;
}

export function JourneyAttribution() {
  const path=usePathname(), search=useSearchParams().toString();
  const [shown, setShown] = useState<Preference>(null);
  const choice = shown?.choice ?? null;
  const [ready,setReady]=useState(false),[open,setOpen]=useState(false);
  // An earlier Accept covered SOS visit history only. Keep that permission
  // separate until the visitor chooses whether to allow Google cookies.
  const needsCookieUpdate = choice === "yes" && shown?.googleMeasurement === undefined;
  const deadline = shown?.until ?? 0;
  const bar = useRef<HTMLElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const focusMainAfterChoice = useRef(false);
  const settingsButton=useRef<HTMLButtonElement>(null);
  const [grantUnavailable, setGrantUnavailable] = useState(false);
  const [cannotSaveRefusal, setCannotSaveRefusal] = useState(false);
  const [withdrawPending,setWithdrawPending]=useState(false);
  const [captureEnabled,setCaptureEnabled]=useState(false),[visitFailed,setVisitFailed]=useState(false),[retry,setRetry]=useState(0);
  const acknowledgedWithdrawal=useRef<string|null>(null);
  const [withdrawalProof,setWithdrawalProof]=useState<string|null|undefined>();
  const fallbackProof=useRef<string|null|undefined>(undefined);
  const expiresAt=useRef(0),memoryOnly=useRef(false),consentToken=useRef<string|undefined>(undefined);
  const chain=useRef(Promise.resolve()),currentChoice=useRef<string|null>(null),active=useRef<AbortController|null>(null);
  useEffect(()=>{
    let stopped=false;const controller=new AbortController();
    const check=async()=>{
      try{
        const response=await fetch("/api/journey/",{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])});
        const body=response.ok?await response.json():null;
        if(!stopped){setCaptureEnabled(body?.enabled===true);if(body)setWithdrawalProof(typeof body.withdrawalProof==="string"?body.withdrawalProof:null);}
      }catch{if(!stopped)setCaptureEnabled(false);}
    };
    void check();const visible=()=>{if(document.visibilityState==="visible")void check();};
    document.addEventListener("visibilitychange",visible);addEventListener("online",check);
    const timer=setInterval(check,60000);
    return ()=>{stopped=true;controller.abort();document.removeEventListener("visibilitychange",visible);removeEventListener("online",check);clearInterval(timer);};
  },[path,search,retry]);
  const restore = useCallback(() => {
    let unavailable = false;
    const p = readPreference(() => { unavailable = true; }), value = p?.choice ?? null;
    setGrantUnavailable(unavailable);
    currentChoice.current = value;
    expiresAt.current = p?.until ?? 0;
    consentToken.current = p?.token;
    fallbackProof.current = undefined;
    if (value !== "no") setWithdrawPending(false);
    acknowledgedWithdrawal.current = p?.withdrawn === true ? p.token ?? "cookie" : null;
    memoryOnly.current = false;
    active.current?.abort();
    setCannotSaveRefusal(!!tabRefusal());
    setShown(p);
    applyMeasurementStorage(value === "yes" && p?.googleMeasurement === true);
  }, []);
  useEffect(()=>{
    restore();setReady(true);
    const sync=(event:StorageEvent)=>{if(event.key===key || event.key===null)restore();};
    addEventListener("storage",sync);
    return ()=>{removeEventListener("storage",sync);active.current?.abort();};
  },[restore]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    const check=()=>{
      clearTimeout(timer);
      if(!currentChoice.current)return;
      const remaining=expiresAt.current-Date.now();
      if(remaining>0){timer=setTimeout(check,Math.min(remaining,2_147_000_000));return;}
      currentChoice.current=null;active.current?.abort();setShown(null);applyMeasurementStorage(false);
    };
    check();document.addEventListener("visibilitychange",check);addEventListener("pageshow",check);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",check);removeEventListener("pageshow",check);};
  },[choice,path,search,deadline]);
  useEffect(()=>{
    if(!ready || choice!=="yes" || !captureEnabled || withdrawalProof===undefined)return;
    // Each navigation owns its immutable path/query snapshot, even while an earlier
    // request is pending. Search-only navigation is observed too.
    const token=consentToken.current;
    const previousProof=withdrawalProof;
    const params=new URLSearchParams(search);
    const touch={path,referrer:document.referrer,...Object.fromEntries(campaignKeys.map(k=>[k,params.get(k)||""]))};
    chain.current=chain.current.then(async()=>{
      if(!token || token!==consentToken.current || currentChoice.current!=="yes" || Date.now()>=expiresAt.current || (!memoryOnly.current && storedChoice()!=="yes"))return;
      const controller=new AbortController();active.current=controller;
      try {
        const response=await fetch("/api/journey/",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...touch,consent:true,consentToken:token,previousProof}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])});
        if(!response.ok)throw new Error("VISIT_NOT_SAVED");
        if(currentChoice.current==="yes")setVisitFailed(false);
      }
      catch {if(!controller.signal.aborted && currentChoice.current==="yes")setVisitFailed(true);}
      finally {if(active.current===controller)active.current=null;}
    });
    setJourneyPending(chain.current);
  },[choice,path,search,ready,captureEnabled,retry,withdrawalProof]);
  useEffect(()=>{
    if(!ready || choice!=="no")return;
    const token=shown?.token;
    if(fallbackProof.current===undefined)fallbackProof.current=withdrawalProof;
    const proof=fallbackProof.current;
    if(proof===undefined && !token){setWithdrawPending(true);return;}
    if(acknowledgedWithdrawal.current===(token??"cookie")){setWithdrawPending(false);return;}
    let cancelled=false,inFlight=false,attempts=0,timer:ReturnType<typeof setTimeout>|undefined;
    setWithdrawPending(true);
    const attempt=()=>{
      if(cancelled || inFlight || attempts>=3)return;
      inFlight=true;attempts++;
      chain.current=chain.current.then(async()=>{
        let acknowledged=false;
        try {acknowledged=(await fetch("/api/journey/",{method:"DELETE",headers:{...(token?{"x-sos-consent-generation":token}:{}),...(proof?{"x-sos-withdrawal-proof":proof}:{})},signal:AbortSignal.timeout(5000)})).ok;}
        catch {/* A missing response must not be reported as a saved withdrawal. */}
        inFlight=false;
        if(acknowledged && proof!==undefined){
          if (!cancelled && currentChoice.current === "no" && consentToken.current === token) {
            acknowledgedWithdrawal.current = token ?? "cookie";
          }
          await withPreferenceLock(() => {
            try {
              const pending = tabRefusal();
              if (pending && pending.token === token && pending.until === deadline) {
                sessionStorage.setItem(key, JSON.stringify({ ...pending, withdrawn: true }));
              }
            } catch { /* Keep the pending refusal for a later retry. */ }
            try{const stored=JSON.parse(localStorage.getItem(key)||"null");
              if(stored?.choice==="no" && stored.token===token && stored.until===deadline)localStorage.setItem(key,JSON.stringify({...stored,withdrawn:true}));
            }catch{/* In-memory acknowledgement still avoids repeat requests in this tab. */}
          });
        }
        if(cancelled)return;
        if(acknowledged && proof!==undefined)setWithdrawPending(false);
        else if(attempts<3)timer=setTimeout(attempt,attempts*1500);
      });
    };
    const resume=()=>{if(acknowledgedWithdrawal.current!==(token??"cookie") && !inFlight && document.visibilityState==="visible"){attempts=0;attempt();}};
    attempt();addEventListener("online",resume);document.addEventListener("visibilitychange",resume);
    return ()=>{cancelled=true;clearTimeout(timer);removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);};
  },[choice,shown?.token,shown?.withdrawn,deadline,path,search,ready,withdrawalProof]);
  useEffect(() => {
    if (focusMainAfterChoice.current) {
      focusMainAfterChoice.current = false;
      document.querySelector("main")?.focus({ preventScroll: true });
    }
  }, [choice, needsCookieUpdate]);
  function choose(value: Exclude<Choice, null>) {
    void withPreferenceLock(locked => {
      // Compare with the choice displayed at click time, even if the other
      // tab's storage event has not yet been delivered. Decline takes priority.
      let unavailable = false;
      const saved = readPreference(() => { unavailable = true; });
      if (value === "yes" && (unavailable || !sameChoice(saved, shown))) {
        restore();
        setOpen(false);
        return;
      }
      if (value === "yes") {
        const pending = tabRefusal();
        const persistent = readPreference(() => { unavailable = true; }, true);
        // A newer persistent refusal must not be replaced by an older tab.
        if (!locked || unavailable || (pending && persistent?.choice === "no" && !sameChoice(pending, persistent))) {
          setGrantUnavailable(true);
          return;
        }
      }
      const renew = value !== "yes" || choice !== "yes" || !shown?.token || Date.now() >= deadline;
      let token = saved?.token ?? consentToken.current;
      if (value === "yes" && renew) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
      }
      const next = { choice: value, until: renew ? Date.now() + 90*86400000 : deadline, token, googleMeasurement: value === "yes" };
      setCannotSaveRefusal(false);
      setGrantUnavailable(false);
      try {
        localStorage.setItem(key, JSON.stringify(next));
        memoryOnly.current = false;
      } catch {
        if (value === "yes") {
          setGrantUnavailable(true);
          return;
        }
        memoryOnly.current = true;
        // Even at quota, removing the old permission can still succeed.
        try {
          localStorage.removeItem(key);
          localStorage.setItem(key, JSON.stringify({choice: value, until: next.until, token}));
          memoryOnly.current = false;
        } catch {
          setCannotSaveRefusal(true);
        }
      }
      try {
        if (memoryOnly.current && value === "no") sessionStorage.setItem(key, JSON.stringify(next));
        else if (tabRefusal()) sessionStorage.removeItem(key);
      } catch {
        // Never grant when a fallback refusal could not be cleared.
        if (value === "yes") {
          try { localStorage.removeItem(key); } catch { /* The refusal remains in this tab. */ }
          setGrantUnavailable(true);
          return;
        }
      }
      if (value === "yes" && !sameChoice(readPreference(), next)) {
        restore();
        setGrantUnavailable(true);
        return;
      }
      focusMainAfterChoice.current = choice === null || needsCookieUpdate;
      if (value === "no") fallbackProof.current = withdrawalProof;
      if (!needsCookieUpdate || renew) active.current?.abort();
      currentChoice.current = value;
      expiresAt.current = next.until;
      consentToken.current = token;
      setShown(next);
      setOpen(false);
      setVisitFailed(false);
      applyMeasurementStorage(value==="yes");
      settingsButton.current?.focus();
    });
  }
  const firstOffer = ready && (choice === null || needsCookieUpdate);
  useEffect(() => {
    const panel = bar.current, space = spacer.current;
    if (!firstOffer || !panel || !space) return;
    const reserveSpace = () => { space.style.height = panel.getBoundingClientRect().height + "px"; };
    reserveSpace();
    const observer = new ResizeObserver(reserveSpace);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [firstOffer]);
  if(!ready)return null;
  const actionStyle = "min-h-11 min-w-11 rounded-md px-1.5 font-medium text-navy hover:bg-slate-100 disabled:opacity-50";
  const explanation = <>
    {needsCookieUpdate
      ? "SOS visit history is on. Accept adds Google cookies to measure visits and advertising results. Decline turns both off."
      : "Google measures activity without measurement cookies until you accept. Accept lets Google use cookies to measure visits and advertising results, and lets SOS link visits to inquiries and purchases."}
    {" "}Sharing form contact details requires a separate choice.
    {" "}<a className="underline underline-offset-2" href="/privacy-policy/">Privacy policy</a>
  </>;
  const actions = <>
    {grantUnavailable && <span role="status">Your browser could not verify cookie settings.</span>}
    <button type="button" className={actionStyle + " bg-steel-mist"} disabled={withdrawPending} onClick={() => choose("yes")}>Accept</button>
    <button type="button" className={actionStyle + " bg-white"} onClick={() => choose("no")}>Decline</button>
  </>;
  if (firstOffer) return (
    <>
      <section ref={bar} aria-label="We use cookies" className="fixed inset-x-0 bottom-0 z-40 max-h-[75dvh] overflow-y-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] text-[13px] text-slate-800 sm:text-sm">
        <div className="mx-auto max-w-7xl px-2 sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-1 py-1 sm:justify-end">
            <span className="mr-1 font-medium">{needsCookieUpdate ? "Accept adds Google cookies. Decline turns off SOS visit history too." : "We use cookies"}</span>
            {actions}
            <button type="button" aria-expanded={open} aria-controls="cookie-details" className={actionStyle + " underline underline-offset-2"} onClick={() => setOpen(!open)}>Details</button>
          </div>
          <p id="cookie-details" hidden={!open} className="ml-auto max-w-xl pb-3">{explanation}</p>
        </div>
      </section>
      <div ref={spacer} aria-hidden="true" className="order-last shrink-0" />
    </>
  );

  const footer = document.getElementById("visit-history-settings");
  return footer && createPortal(
    <section aria-label="Optional visit history" className="mb-2 text-sm text-white">
      <button type="button" ref={settingsButton} aria-expanded={open} aria-controls="visit-history-options"
        className="min-h-11 underline underline-offset-2" onClick={() => setOpen(!open)}>
        Visit-history settings
      </button>
      <div id="visit-history-options" hidden={!open} className="max-w-3xl pb-3">
        <p className="mb-2">
          {choice === "yes" ? "Your preference is Accept." : choice === "no" ? "Your preference is Decline." : "Optional visit history is off."}
        </p>
        {!captureEnabled && <p className="mb-2">SOS visit history is paused or unavailable.</p>}
        <p className="mb-2">{explanation}</p>
        <div className="flex gap-2">{actions}</div>
      </div>
      {choice === "yes" && visitFailed && <p role="status">This visit could not be saved. You can continue browsing or <button type="button" className="min-h-11 underline" onClick={() => setRetry(n => n+1)}>retry saving this visit</button>.</p>}
      {cannotSaveRefusal && choice === "no" && (
        <p role="alert" className="fixed inset-x-0 bottom-0 z-40 bg-white p-3 text-sm text-navy">
          Tracking cookies are off in this tab. Your browser could not save the change. Clear site data before returning.
        </p>
      )}
      {choice === "no" && withdrawPending && <p role="status">New visit tracking is off. We’re still saving your withdrawal for previously linked visits and will retry automatically while this page is open.</p>}
    </section>,
    footer
  );
}
