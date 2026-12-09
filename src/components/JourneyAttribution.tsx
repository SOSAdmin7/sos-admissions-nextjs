"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useSearchParams } from "next/navigation";
import { setJourneyPending } from "@/lib/journey-client";
import { campaignKeys } from "@/lib/attribution";
const key="sos_measurement_preference_v1";
function storedChoice(){
  try { const p=JSON.parse(localStorage.getItem(key)||"null");return p && p.until>Date.now() && (p.choice==="no" || (p.choice==="yes" && /^[a-f0-9]{64}$/.test(p.token??"")))?p.choice:null; }
  catch { return null; }
}
export function JourneyAttribution() {
  const path=usePathname(), search=useSearchParams().toString();
  const [choice,setChoice]=useState<string|null>(null),[ready,setReady]=useState(false),[open,setOpen]=useState(false);
  const focusMainAfterChoice = useRef(false);
  const settingsButton=useRef<HTMLButtonElement>(null);
  const [withdrawPending,setWithdrawPending]=useState(false);
  const [captureEnabled,setCaptureEnabled]=useState(false),[visitFailed,setVisitFailed]=useState(false),[retry,setRetry]=useState(0);
  const acknowledgedWithdrawal=useRef<string|null>(null);
  const [hasIdentity,setHasIdentity]=useState(false);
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
        if(!stopped){setCaptureEnabled(body?.enabled===true);setHasIdentity(body?.hasIdentity===true);if(body)setWithdrawalProof(typeof body.withdrawalProof==="string"?body.withdrawalProof:null);}
      }catch{if(!stopped)setCaptureEnabled(false);}
    };
    void check();const visible=()=>{if(document.visibilityState==="visible")void check();};
    document.addEventListener("visibilitychange",visible);addEventListener("online",check);
    const timer=setInterval(check,60000);
    return ()=>{stopped=true;controller.abort();document.removeEventListener("visibilitychange",visible);removeEventListener("online",check);clearInterval(timer);};
  },[path,search,retry]);
  useEffect(()=>{
    const p=storedChoice();currentChoice.current=p;setChoice(p);setReady(true);
    try{const stored=JSON.parse(localStorage.getItem(key)||"null");expiresAt.current=stored?.until??0;consentToken.current=stored?.token;if(stored?.withdrawn===true)acknowledgedWithdrawal.current=stored.token??"cookie";}catch{/* No stored permission. */}
    const sync=(event:StorageEvent)=>{if(event.key===key || event.key===null){const value=storedChoice();currentChoice.current=value;active.current?.abort();setChoice(value);
      try{const stored=JSON.parse(localStorage.getItem(key)||"null");expiresAt.current=stored?.until??0;consentToken.current=stored?.token;if(stored?.withdrawn===true)acknowledgedWithdrawal.current=stored.token??"cookie";}catch{expiresAt.current=0;}}};
    addEventListener("storage",sync);
    return ()=>{removeEventListener("storage",sync);active.current?.abort();};
  },[]);
  useEffect(()=>{
    const check=()=>{if(currentChoice.current==="yes" && Date.now()>=expiresAt.current){currentChoice.current=null;active.current?.abort();setChoice(null);}};
    check();const timer=setInterval(check,60000);document.addEventListener("visibilitychange",check);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[path,search]);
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
    const token=consentToken.current;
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
          acknowledgedWithdrawal.current=token??"cookie";
          try{const stored=JSON.parse(localStorage.getItem(key)||"null");
            if(stored?.choice==="no" && stored.token===token)localStorage.setItem(key,JSON.stringify({...stored,withdrawn:true}));
          }catch{/* In-memory acknowledgement still avoids repeat requests in this tab. */}
        }
        if(cancelled)return;
        if(acknowledged && proof!==undefined)setWithdrawPending(false);
        else if(attempts<3)timer=setTimeout(attempt,attempts*1500);
      });
    };
    const resume=()=>{if(acknowledgedWithdrawal.current!==(token??"cookie") && !inFlight && document.visibilityState==="visible"){attempts=0;attempt();}};
    attempt();addEventListener("online",resume);document.addEventListener("visibilitychange",resume);
    return ()=>{cancelled=true;clearTimeout(timer);removeEventListener("online",resume);document.removeEventListener("visibilitychange",resume);};
  },[choice,path,search,ready,withdrawalProof]);
  useEffect(() => {
    if (focusMainAfterChoice.current) {
      focusMainAfterChoice.current = false;
      document.querySelector("main")?.focus({ preventScroll: true });
    }
  }, [choice]);
  function choose(value:string){
    focusMainAfterChoice.current = choice === null && captureEnabled;
    if(value==="no")fallbackProof.current=withdrawalProof;
    const renew=value!=="yes" || currentChoice.current!=="yes" || !consentToken.current || Date.now()>=expiresAt.current;
    if(value==="yes" && renew)consentToken.current=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    currentChoice.current=value;active.current?.abort();setChoice(value);setOpen(false);setVisitFailed(false);
    if(renew)expiresAt.current=Date.now()+90*86400000;
    try{localStorage.setItem(key,JSON.stringify({choice:value,until:expiresAt.current,token:consentToken.current}));memoryOnly.current=false;}catch{memoryOnly.current=true;}
    settingsButton.current?.focus();
  }
  if(!ready || (!captureEnabled && choice===null && !hasIdentity))return null;
  const firstOffer = choice === null && captureEnabled;
  const actionStyle = "min-h-11 rounded-md border border-slate-400 bg-white px-3 text-sm font-medium text-navy hover:bg-slate-100 disabled:opacity-50";
  const consentOptions = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <p className="min-w-0 flex-1 basis-64">
        Allow SOS to remember visits and link them to inquiries, purchases and Google ads? Existing analytics are separate.
        {" "}<a className="underline underline-offset-2" href="/privacy-policy/">Privacy policy</a>
      </p>
      <div className="flex gap-2">
        <button type="button" className={actionStyle} disabled={!captureEnabled || withdrawPending} onClick={() => choose("yes")}>Allow</button>
        <button type="button" className={actionStyle} onClick={() => choose("no")}>Decline</button>
      </div>
    </div>
  );
  if (firstOffer) return (
    <section aria-label="Optional visit history" className="border-b border-slate-200 bg-slate-50 text-sm text-slate-800">
      <div className="mx-auto max-w-7xl px-4 py-1 sm:px-6 lg:px-8">{consentOptions}</div>
    </section>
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
          {choice === "yes" ? "Your preference is Allow." : choice === "no" ? "Your preference is Decline." : "Optional visit history is off."}
        </p>
        {!captureEnabled && <p className="mb-2">Visit history is paused or unavailable. You can still decline to withdraw permission.</p>}
        {consentOptions}
      </div>
      {choice === "yes" && visitFailed && <p role="status">This visit could not be saved. You can continue browsing or <button type="button" className="min-h-11 underline" onClick={() => setRetry(n => n+1)}>retry saving this visit</button>.</p>}
      {choice === "no" && withdrawPending && <p role="status">New visit tracking is off. We’re still saving your withdrawal for previously linked visits and will retry automatically while this page is open.</p>}
    </section>,
    footer
  );
}
