"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { publishFormMeasurement, readPreference } from "@/lib/measurement-consent";
import { awaitJourneyAttribution } from "@/lib/journey-client";
import { forms, type FormKind } from "@/lib/native-forms/fields";
import { MAX_TEXT_LENGTH } from "@/lib/native-forms/validation";

type MeasurementData = { email: string; phone_number?: string };
type MeasurementWindow = Window & { dataLayer?: unknown[]; sosNativeFormUserData?: () => MeasurementData | undefined };

function publishMeasurementData(w: MeasurementWindow, email: string, phone: string, consent: boolean) {
  const normalizedPhone = phone.trim().replace(/[ ().-]/g, "");
  let data: MeasurementData | undefined = consent ? { email: email.trim() } : undefined;
  if (data && /^\+[1-9]\d{6,14}$/.test(normalizedPhone)) data.phone_number = normalizedPhone;

  const expiresAt = performance.now() + 30_000;
  const read = () => w.sosNativeFormUserData === read && performance.now() < expiresAt && data ? { ...data } : undefined;
  const clear = () => {
    data = undefined;
    window.clearTimeout(timer);
    if (w.sosNativeFormUserData === read) delete w.sosNativeFormUserData;
  };
  const timer = window.setTimeout(clear, 30_000);
  w.sosNativeFormUserData = read;
  return clear;
}

export function NativeAdmissionsForm({ kind, available }: { kind: FormKind; available: boolean }) {
  const spec = forms[kind];
  const attempt = useRef({ serialized: "", id: "" });
  const errorRef = useRef<HTMLParagraphElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const clearMeasurementData = useRef<(() => void) | undefined>(undefined);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    mounted.current = true;
    setHydrated(true);
    return () => {
      mounted.current = false;
      clearMeasurementData.current?.();
    };
  }, []);
  const [measurementConsent, setMeasurementConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [errorAttempt, setErrorAttempt] = useState(0);
  useEffect(() => {
    if (complete) successRef.current?.focus();
    else if (error) errorRef.current?.focus();
  }, [complete, error, errorAttempt]);
  const existing = kind === "ordering" ? "/purchase/" : "/info-form/";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || complete) return;
    inFlight.current = true;
    setBusy(true); setError("");
    let requestStarted = false;
    let rejectedBeforeSave = false;
    let rateLimited = false;
    try {
      const data = new FormData(event.currentTarget);
      const fields = Object.fromEntries(spec.fields.map(field => [field.id, String(data.get(field.id) ?? "")]));
      const serialized = JSON.stringify({ fields, measurementConsent });
      if (uncertain && serialized !== attempt.current.serialized) throw new Error("Please retry with the same answers to avoid sending your information twice.");
      if (attempt.current.serialized !== serialized) attempt.current = { serialized, id: crypto.randomUUID() };
      const currentJourneyToken=()=>{
        const preference = readPreference();
        return preference?.choice === "yes" ? preference.token : undefined;
      };
      await awaitJourneyAttribution(!!currentJourneyToken());
      const journeyToken=currentJourneyToken(), journeyConsent=!!journeyToken;
      requestStarted = true;
      const response = await fetch("/api/native-forms/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id: attempt.current.id, fields, measurementConsent, journeyConsent, journeyToken, website: data.get("website") ?? "" }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => null);
      rateLimited = response.status === 429;
      rejectedBeforeSave = !response.ok && ["not_attempted", "rejected"].includes(result?.saveStatus) && typeof result?.error === "string";
      if (!response.ok || result?.id !== attempt.current.id) throw new Error(typeof result?.error === "string" ? result.error : "We could not save your information. Please try again.");
      attempt.current = { serialized: "", id: "" };
      if (!mounted.current) return;
      // Remove the saved answers from the DOM before publishing the tracking event.
      flushSync(() => setComplete(true));
      const w: MeasurementWindow = window;
      let leaving = false;
      const leave = () => {
        if (!mounted.current || kind !== "ordering" || leaving) return;
        leaving = true;
        window.location.assign("/payment/");
      };
      // Saving and navigation must survive a third-party tracking failure.
      if (kind === "ordering") window.setTimeout(leave, 1600);
      try {
        if (["sosadmissions.com", "www.sosadmissions.com"].includes(w.location.hostname)) {
          clearMeasurementData.current?.();
          const clearData = publishMeasurementData(w, fields.Field4, fields[kind === "ordering" ? "Field326" : "Field8"], measurementConsent);
          clearMeasurementData.current = clearData;
          const finish = publishFormMeasurement(measurementConsent, {
            event: "sos_native_form_submitted",
            form_name: kind,
            form_submission_id: result.id,
            enhanced_conversion_consent: measurementConsent ? "granted" : "denied",
            eventCallback: leave,
            eventTimeout: 1500,
          }, clearData);
          clearMeasurementData.current = finish ?? clearData;
        }
      } catch { /* The saved submission remains successful if tracking fails. */ }
    } catch (failure) {
      if (!mounted.current) return;
      const mayHaveSaved = uncertain || (requestStarted && !rejectedBeforeSave);
      setUncertain(mayHaveSaved);
      setErrorAttempt(value => value + 1);
      setError(mayHaveSaved
        ? rateLimited
          ? "We could not confirm receipt. Please wait 15 minutes, then retry with the same answers to avoid sending your information twice."
          : "We could not confirm receipt. Please retry with the same answers to avoid sending your information twice."
        : requestStarted && failure instanceof Error
          ? failure.message
          : "We could not prepare your form. Your answers are still here. Please try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const inputClass = "mt-2 block w-full rounded-md border border-slate-400 bg-white px-3 py-3 text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700 disabled:bg-slate-100";
  return (
    <section className="bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        {!available && <p role="status" className="mb-5 rounded-md bg-amber-50 p-4">This form is temporarily unavailable. Please <a className="font-semibold underline" href={existing}>use our existing form</a>.</p>}
        {!hydrated && available && <p className="mb-5 text-sm">You can also <a className="underline" href={existing}>use our existing form</a>.</p>}
        {complete && <div ref={successRef} tabIndex={-1} role="status" className="rounded-md bg-green-50 p-5 text-green-900">
          <h2 className="text-xl font-bold">{kind === "ordering" ? "Your information has been saved" : "Form completed"}</h2>
          <p className="mt-2">{kind === "ordering" ? "Continue to the secure payment page to complete your purchase." : "Thank you. We have received your information."}</p>
          {kind === "ordering" && <Link href="/payment/" className="mt-3 inline-block font-semibold underline">Continue to payment</Link>}
        </div>}
        {!complete && <form id={`sos-${kind}-form`} method="post" action="/api/native-forms/" onSubmit={submit} aria-busy={busy}>
          <p className="mb-5 text-sm text-slate-600">Fields marked with * are required.</p>
          {spec.sectionHeading && <h2 className="mb-5 text-xl font-semibold text-navy">{spec.sectionHeading}</h2>}
          <fieldset disabled={busy || !available || !hydrated}>
            <legend className="sr-only">{spec.title}</legend>
            {spec.fields.map(field => {
              const id = `sos-${kind}-${field.id}`;
              const autocomplete = field.id === "Field4" ? "email" : field.id === "Field323" ? "name" : (field.id === "Field8" || (kind === "ordering" && field.id === "Field326")) ? "tel" : "off";
              return <div key={field.id} className="mb-6">
                <label htmlFor={id} className="block font-medium text-slate-900">{field.label}{field.required && <span aria-hidden="true"> *</span>}</label>
                {field.type === "textarea" ? <><textarea className={inputClass} id={id} name={field.id} rows={4} readOnly={uncertain} maxLength={MAX_TEXT_LENGTH} placeholder={field.placeholder} aria-describedby={`${id}-limit`} /><p id={`${id}-limit`} className="mt-1 text-xs text-slate-600">Up to 10,000 characters.</p></> : <input className={inputClass} id={id} name={field.id} type={field.type} readOnly={uncertain} required={field.required} maxLength={field.maxLength ?? undefined} placeholder={field.placeholder} autoComplete={autocomplete} />}
              </div>;
            })}
            <div hidden aria-hidden="true"><label htmlFor={`sos-${kind}-website`}>Website</label><input id={`sos-${kind}-website`} name="website" tabIndex={-1} autoComplete="off" /></div>
            <label className="mb-5 flex items-start gap-3 text-sm text-slate-700">
              <input className="mt-0.5 size-4 shrink-0 accent-blue-700" type="checkbox" name="measurementConsent"
                checked={measurementConsent} disabled={uncertain} onChange={event => setMeasurementConsent(event.currentTarget.checked)} />
              Allow SOS Admissions to share my email address and phone number with Google to measure advertising results. (Optional)
            </label>
            <p className="mb-5 text-sm text-slate-600">We use this information to respond to your request. <Link href="/privacy-policy/" className="underline">Privacy policy</Link></p>
            <button type="submit" className="rounded-md bg-navy px-6 py-3 font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 disabled:opacity-60">{busy ? "Saving..." : uncertain ? "Retry submission" : kind === "ordering" ? "Continue to payment" : "Submit information"}</button>
          </fieldset>
          {error && <div className="mt-4 rounded-md bg-red-50 p-4 text-red-900"><p ref={errorRef} tabIndex={-1} role="alert">{error}</p><a className="mt-2 inline-block underline" href={existing}>Use our existing form</a></div>}
          <noscript><p className="mt-4">Please enable JavaScript or <a href={existing}>use the existing form</a>.</p></noscript>
        </form>}
      </div>
    </section>
  );
}
