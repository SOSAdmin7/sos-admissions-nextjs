"use client";

import { useEffect } from "react";
import { preferenceKey, readPreference } from "@/lib/measurement-consent";

// The December UI is retired. Finish any unacknowledged withdrawals from it,
// without starting new visit histories, posting consent or displaying anything.
export function JourneyAttribution() {
  useEffect(() => {
    const saved = readPreference();
    if (saved?.choice !== "no" || saved.withdrawn) return;
    const controller = new AbortController();
    let active = false;
    let attempts = 0;
    // Use only identities tied to the original refusal. A token-only entry
    // cannot establish whether a different cookie today was present then.
    // For cookie-only choices bind retries to the first proof.
    let withdrawalProof: string | null | undefined = saved.withdrawalProof;
    let timer: ReturnType<typeof setTimeout>;
    const current = () => {
      const p = readPreference();
      return p?.choice === "no" && p.token === saved.token && p.withdrawalProof === saved.withdrawalProof && !p.withdrawn;
    };
    const retry = async () => {
      if (active || !current() || attempts >= 3 || controller.signal.aborted) return;
      active = true;
      attempts++;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
        if (!saved.token && withdrawalProof === undefined) {
          const status = await fetch("/api/journey/", { cache: "no-store", signal });
          if (!status.ok) throw new Error();
          const body = await status.json();
          if (body.hasIdentity && !body.withdrawalProof) throw new Error();
          withdrawalProof = body.withdrawalProof ?? null;
        }
        if (controller.signal.aborted || !current()) return;
        // A valid token can mask a failed proof in a combined request.
        // Acknowledge each recorded target independently before marking done.
        const targets: Record<string, string>[] = [];
        if (saved.token) targets.push({ "x-sos-consent-generation": saved.token });
        if (withdrawalProof) targets.push({ "x-sos-withdrawal-proof": withdrawalProof });
        for (const headers of targets) {
          if (signal.aborted || !current()) return;
          const response = await fetch("/api/journey/", { method: "DELETE", signal, headers });
          if (!response.ok) throw new Error();
        }
        if (!controller.signal.aborted && current()) {
          localStorage.setItem(preferenceKey, JSON.stringify({ ...saved, withdrawn: true }));
        }
      } catch {
        if (!controller.signal.aborted && attempts < 3) timer = setTimeout(retry, attempts * 1500);
      } finally { active = false; }
    };
    const resume = () => { if (!active) { attempts = 0; void retry(); } };
    void retry();
    addEventListener("online", resume);
    return () => { controller.abort(); clearTimeout(timer); removeEventListener("online", resume); };
  }, []);
  return null;
}
