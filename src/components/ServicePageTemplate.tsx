import type { ReactNode } from "react";
import { PhoneText } from "@/components/PhoneLink";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServiceBySlug } from "@/data/services";
import { faqItems } from "@/data/faqs";
import { LegacyYouTubeCard } from "./LegacyMedia";
import { ClientSchools } from "./ClientSchools";
import { TrustBar } from "./TrustLogos";
import { getLegacyServiceAssets } from "@/lib/legacyAssets";
import { SourcePricing, sourceData } from "./SourcePricing";
import { TestimonialsSection } from "./TestimonialsSection";
import { PageDetails } from "./PageDetails";
import { RelatedServices } from "./RelatedServices";
const interviewTitles: Record<string, string> = {
  "college-interviews": "College Interview Coaching",
  "graduate-school-interview": "Graduate School Interview Coaching",
  "mba-interview": "MBA Interview Coaching",
  "medical-school-interview": "Medical School Interview Coaching",
  "medical-residency-interview": "Medical Residency Interview Coaching",
};
const graduateProgramLinks: Record<string, string> = {
  "Computer Science (MS & PhD)": "/computer-science-admissions-consultant/",
  "Law (JD)": "/law-school-application/",
  "Dentistry (DDS & DMD)": "/dental-school-application/",
  "Medicine (MD & DO)": "/medical-school-admissions-consulting/",
  "Nursing (MSN, NP, CRNA, & DNP)": "/general-nursing/",
  "Psychology (MS, PhD, & PsyD)": "/psychology-counseling-admissions/",
  "Veterinary Medicine (DVM)": "/veterinary-school-admissions/",
  "Speech-Language Pathology (SLP)": "/speech-language-pathology-slp-admissions-consultant/",
};
const programLinkClass = "text-navy underline underline-offset-4 hover:text-[#B94224] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
export default function ServicePageTemplate({
  slug,
  legacyVariant,
}: {
  slug: string;
  legacyVariant?: string;
}) {
  const service = getServiceBySlug(slug);
  if (!service) notFound();
  const sourceSlug =
    legacyVariant && sourceData[legacyVariant]
      ? legacyVariant
      : service.sourceSlug;
  const source = sourceData[sourceSlug];
  const title = interviewTitles[sourceSlug] || service.heroStatement;
  const assets = getLegacyServiceAssets(legacyVariant ?? slug);
  const videos = assets.extraVideos ?? [];
  const features = source?.features.length ? source.features : service.features;
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: title,
    description: source?.intro || service.longDescription,
    url: `https://sosadmissions.com/${sourceSlug}/`,
    provider: { "@id": "https://sosadmissions.com/#organization" },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
      <ServicePageLayout
        title={title}
        intro={source?.intro || service.longDescription}
        features={features}
        media={videos.length > 0 && (
          <div className="space-y-4 mb-5" data-service-videos>
            {videos.map((v) => (
              <LegacyYouTubeCard key={v.id} video={v} className="mx-auto" />
            ))}
          </div>
        )}
        related={
          <>
            {assets.clientStrip && (
              <ClientSchools image={assets.clientStrip} label={assets.clientLabel || `${title} Clients Have Gone To:`} />
            )}
            <RelatedServices slug={sourceSlug} />
          </>
        }
        featureNote={
          <>
            {sourceSlug === "law-school-application" && (
              <div className="sos-panel mt-6 rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-xl font-bold mb-3">Law School Transfers</h2>
                <p>
                  We also help current law students transfer to a new law school.
                  One client came to us devastated after being academically
                  dismissed from a law school ranked near 100, unsure he would
                  ever have the chance to become a lawyer. We helped him transfer
                  successfully to a law school ranked near 50. By the end, he was
                  wondering why he had not tried to transfer sooner.
                </p>
              </div>
            )}
            {sourceSlug === "mba" && (
              <p className="mt-5">
                <Link
                  href="/mba-recommender-questions/"
                  className="text-navy underline"
                >
                  See the MBA recommender question guide
                </Link>
              </p>
            )}
          </>
        }
      >
        <SourcePricing slug={sourceSlug} />
        <TestimonialsSection program={sourceSlug} />
        <PageDetails slug={sourceSlug} />
      </ServicePageLayout>
    </>
  );
}

type ServicePageLayoutProps = {
  title: string;
  intro: string;
  features: string[];
  media?: ReactNode;
  related?: ReactNode;
  featureNote?: ReactNode;
  children: ReactNode;
  questions?: typeof faqItems;
  closing?: string;
};

// Review pages can use the same layout without creating public services or structured data.
export function ServicePageLayout({
  title,
  intro,
  features,
  media,
  related,
  featureNote,
  children,
  questions = faqItems,
  closing = "Discuss your goals with an admissions consultant.",
}: ServicePageLayoutProps) {
  return (
    <>
      <section className="sos-hero bg-white border-b border-slate-200 px-4 py-9 md:py-12 text-center text-navy">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl sm:text-5xl md:text-5xl font-bold leading-tight mb-4 [text-wrap:balance]">
            {title}
          </h1>
          {media}
          <Link
            href="/contact-us/"
            className="inline-flex rounded-full bg-[#C94D2B] text-white px-6 py-3 font-semibold"
          >
            Schedule a Free Initial Consultation
          </Link>
          <p className="text-base md:text-lg text-slate-700 max-w-3xl mx-auto leading-relaxed mt-5">
            {intro}
          </p>
        </div>
      </section>
      <TrustBar />
      {related}
      <section className="py-9 px-4">
        <div className="max-w-5xl mx-auto">
          <h2 className="sos-heading text-3xl font-bold text-navy text-center mb-6">
            How We Can Help
          </h2>
          <ul className="grid sm:grid-cols-4 gap-3">
            {features.map((f, i) => (
              <li
                key={i}
                className={`sos-card rounded-xl border border-slate-200 bg-white p-5 text-charcoal sm:col-span-2 ${
                  features.length % 2 === 1 && i === features.length - 1
                    ? "sm:col-start-2"
                    : ""
                }`}
              >
                {sourceSlug === "graduate-school-application" && graduateProgramLinks[f] ? (
                  <>
                    <Link href={graduateProgramLinks[f]} className={programLinkClass}>{f}</Link>
                    {f === "Nursing (MSN, NP, CRNA, & DNP)" && (
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                        <Link href="/np-admissions/" className={programLinkClass}>NP programs</Link>
                        <Link href="/crna-admissions/" className={programLinkClass}>CRNA programs</Link>
                      </div>
                    )}
                  </>
                ) : f}
              </li>
            ))}
          </ul>
          {featureNote}
        </div>
      </section>
      {children}
      <section className="py-9 px-4">
        <div className="max-w-3xl mx-auto">
          <h2 className="sos-heading text-3xl text-navy font-bold text-center mb-6">
            Frequently Asked Questions
          </h2>
          {questions.map((f) => (
            <details
              key={f.question}
              className="border-b border-slate-200 py-4"
            >
              <summary className="font-semibold cursor-pointer text-navy">
                {f.question}
              </summary>
              <p className="pt-3 text-slate-600 leading-relaxed"><PhoneText>{f.answer}</PhoneText></p>
            </details>
          ))}
        </div>
      </section>
      <section className="bg-white border-t border-slate-200 text-navy text-center px-4 py-10">
        <h2 className="text-2xl sm:text-3xl font-bold mb-5 max-w-3xl mx-auto [text-wrap:balance]">
          {closing}
        </h2>
        <Link
          href="/contact-us/"
          className="inline-flex bg-[#C94D2B] hover:bg-[#B94224] text-white rounded-full px-6 py-3 font-semibold"
        >
          Schedule a Free Initial Consultation
        </Link>
      </section>
    </>
  );
}
