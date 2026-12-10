import { pageMetadata } from "@/lib/page-metadata";
import body from "@/data/privacy-policy-content.json";
export const metadata = pageMetadata({
  title: { absolute: "Privacy Policy and Terms | SOS Admissions" },
  description: "Read SOS Admissions' privacy policy to learn how we collect, use, and protect your personal information when you use our admissions consulting services.",
  alternates: { canonical: "https://sosadmissions.com/privacy-policy/" },
});
export default function Page() {
  return (
    <>
      <section className="bg-white py-10 px-4 text-center">
        <h1 className="text-4xl font-bold text-navy">
          Privacy Policy and Terms
        </h1>
      </section>
      <section className="prose prose-slate max-w-4xl px-4 py-8 mx-auto">
        <h2>Optional visit and advertising measurement</h2>
        <p>Google Analytics and Google Ads receive limited measurement signals without measurement cookies until you choose Accept. Accept lets Google use cookies and advertising click identifiers to measure visits and connect advertising clicks with actions on our site. When you allow SOS visit history, we use a random browser identifier to connect visits for up to 90 days. We save the first and latest page visits, the latest eligible advertising reference and its campaign details, referring domains, visit times and a count of sessions. This is not a complete page-by-page history. When you submit a form, this can help us connect your inquiry with a later payment and measure advertising results. We do not use your IP address as your customer identity.</p>
        <p>You can change this choice in Visit-history settings in the footer. Declining turns off measurement cookies and stops new SOS visit-history capture. We check saved withdrawal status before starting an advertising export and exclude withdrawn browser connections. An export already in progress may finish. A pending message appears if it cannot be saved immediately. Export eligibility also expires 90 days after that browser connection began. Saved visit records and records attached to inquiries remain in our internal reporting history; withdrawal is not deletion. Form contact information is shared for Google conversion measurement only with the separate permission requested on that form. Google receives hashed contact identifiers where provided; hashing does not make them anonymous. Payment reporting uses payment status, amounts and refunds, without collecting card numbers on this site.</p>
      </section>
      <article
        className="prose prose-slate max-w-4xl px-4 py-8 mx-auto prose-headings:text-navy"
        dangerouslySetInnerHTML={{ __html: body }}
      />
    </>
  );
}
