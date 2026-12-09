import { Suspense } from "react";
import { JourneyAttribution } from "@/components/JourneyAttribution";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { GTMScript, GTMNoScript } from "@/components/GTMProvider";
import { SiteInteractions } from "@/components/SiteInteractions";
import { defaultSocialImage, socialAssetUrl } from "@/lib/social-images";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const siteSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://sosadmissions.com/#organization",
      name: "SOS Admissions",
      url: "https://sosadmissions.com/",
      telephone: "+1-310-951-4008",
      logo: socialAssetUrl("/images/brand/sos-logo.png"),
      sameAs: [
        "https://www.facebook.com/sosadmissions/",
        "https://x.com/SOSAdmissions",
        "https://www.linkedin.com/company-beta/18161539/",
        "https://www.pinterest.com/sosinternationaladmissions/",
        "https://www.youtube.com/channel/UCK2J4TknPx-nQL8Ne2VuTJQ",
      ],
    },
    {
      "@type": "WebSite",
      "@id": "https://sosadmissions.com/#website",
      name: "SOS Admissions",
      url: "https://sosadmissions.com/",
      publisher: { "@id": "https://sosadmissions.com/#organization" },
    },
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: {
    default:
      "SOS Admissions | Expert College & Graduate School Admissions Consulting",
    template: "%s | SOS Admissions",
  },
  description:
    "Expert admissions consulting for college, graduate school, MBA, law school, medical school, and residency applications. Decades of experience helping students get into top programs.",
  metadataBase: new URL("https://sosadmissions.com"),
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://sosadmissions.com",
    siteName: "SOS Admissions",
    images: defaultSocialImage(),
    title:
      "SOS Admissions | Expert College & Graduate School Admissions Consulting",
    description:
      "Expert admissions consulting for college, graduate school, MBA, law school, medical school, and residency applications. Decades of experience helping students get into top programs.",
  },
  twitter: {
    card: "summary_large_image",
    site: "@SOSAdmissions",
    images: defaultSocialImage(),
  },
  verification: {
    google: "iCDvsYI-dc9o0s2Xky2Wd2QQ47UoIqpRDEGPFBxKHdk",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  // No site-wide canonical: every page declares its own (old-site URL with
  // trailing slash). A layout-level canonical would wrongly cascade.
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`h-full ${inter.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <meta property="article:publisher" content="https://www.facebook.com/sosadmissions/" />
      </head>
      <body className="min-h-full flex flex-col antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteSchema).replace(/</g, "\\u003c") }} />
        <GTMNoScript />
        <GTMScript />
        <SiteInteractions />
        <Header />
        <Suspense fallback={null}><JourneyAttribution /></Suspense>
        <main tabIndex={-1} className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
