"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isMeasurementHost, measurementQueue, safeTagDocument } from "@/lib/measurement-consent";

const GTM_ID = "GTM-K86JCR92";
const GOOGLE_ADS_ID = "AW-824664390";

type TrackingWindow = Window & {
  dataLayer: unknown[];
  gtag: (...args: unknown[]) => void;
  sosTrackingInitialized?: boolean;
  sosLastTrackedPath?: string;
};

export function GTMScript() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isMeasurementHost(window.location.hostname)) return;
    measurementQueue();
    if (!safeTagDocument()) return;
    const w = window as unknown as TrackingWindow;
    if (!w.sosTrackingInitialized) {
      w.sosTrackingInitialized = true;

      w.gtag("js", new Date());
      w.gtag("config", GOOGLE_ADS_ID);

      // Load GTM
      w.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
      const gtmScript = document.createElement("script");
      gtmScript.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;
      gtmScript.referrerPolicy = "origin";
      gtmScript.async = true;
      document.head.appendChild(gtmScript);

      // Load Google Ads gtag.js (enables gtag conversion calls)
      const gtagScript = document.createElement("script");
      gtagScript.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
      gtagScript.referrerPolicy = "origin";
      gtagScript.async = true;
      document.head.appendChild(gtagScript);
    }
  }, [pathname]);

  useEffect(() => {
    if (!isMeasurementHost(window.location.hostname) || !safeTagDocument() || !pathname) return;
    const w = window as unknown as TrackingWindow;
    const path = pathname.replace(/\/$/, "") + "/";
    // Pathname changes cover committed client navigation and back/forward.
    // Hash/query changes and Strict Mode effect replays do not create entries.
    if (w.sosLastTrackedPath === path) return;
    w.sosLastTrackedPath = path;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({
      event: "sos_route_view",
      sos_route_path: path,
      sos_route_url: window.location.origin + path,
    });
  }, [pathname]);

  return null;
}

export function GTMNoScript() {
  return null;
}
