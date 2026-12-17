import Link from "next/link";
import { ClientSchools } from "@/components/ClientSchools";
import { LegacyYouTubeCard } from "@/components/LegacyMedia";
import { PhoneLink } from "@/components/PhoneLink";
import { RelatedServices } from "@/components/RelatedServices";
import { ServicePageLayout } from "@/components/ServicePageTemplate";
import { SourcePricing } from "@/components/SourcePricing";
import { faqItems } from "@/data/faqs";
import { getLegacyServiceAssets } from "@/lib/legacyAssets";

const fields = [
  "Aerospace Engineering",
  "Biomedical Engineering",
  "Chemical Engineering",
  "Civil Engineering",
  "Computer Engineering",
  "Electrical Engineering",
  "Environmental Engineering",
  "Industrial Engineering",
  "Mechanical Engineering",
];

const features = [
  "Engineering Program Selection",
  "College, Master’s and PhD Application Planning",
  "Personal Statements and Statements of Purpose",
  "Research and Thesis Proposals",
  "Common App and Supplemental Essays",
  "Academic Resumes and CVs",
  "Letters of Recommendation",
  "College and Graduate School Interview Coaching",
];

const related = [
  { label: "Undergraduate Admissions", href: "/college-admissions/" },
  { label: "Graduate School Admissions", href: "/graduate-school-application/" },
  { label: "PhD Admissions", href: "/phd-application-consulting/" },
  { label: "Graduate School Interviews", href: "/graduate-school-interview/" },
  { label: "Personal Statements", href: "/personal-statement/" },
  { label: "Letters of Recommendation", href: "/letters-of-recommendation/" },
];

const questions = [
  {
    question: "How can I choose an engineering major before I apply to college?",
    answer: "You may have more time to decide than you think. We check whether each college asks you to apply to a specific major or lets you explore several fields before you choose one. We can also help you compare first-year courses and explain what drew you to engineering in your application essays.",
  },
  {
    question: "Can you help me decide where to apply for a master’s degree in engineering?",
    answer: "Yes. We review your coursework, grades, research and work experience with you. If you plan to write a thesis, we also look at which departments have faculty working in your field. We then help you choose a list of schools that fits your qualifications and goals.",
  },
  {
    question: "What should I include in my engineering statement of purpose?",
    answer: "Start with the department’s instructions. Some schools ask you to describe your research in the statement of purpose. Others ask for a separate proposal. We review each application with you and help you decide which projects to discuss, how to explain your contribution and why you chose that program.",
  },
  {
    question: "Do you prepare applicants for PhD interviews?",
    answer: "Yes. In a practice interview, we ask you about your previous research, the questions you hope to study and the faculty members you would like to work with. Your consultant gives you feedback on your answers and helps you prepare for follow-up questions.",
  },
  ...faqItems,
];

export default function EngineeringAdmissions() {
  const { extraVideos, clientStrip } = getLegacyServiceAssets("masters-degree");
  return (
    <ServicePageLayout
      title="Get Into Top Engineering Schools"
      intro="Our consultants help students apply to undergraduate, master’s and PhD programs in engineering. For college applications, we help you choose schools and develop your Common App and supplemental essays. For graduate school, we work with you on your statement of purpose, research proposal and interview preparation."
      features={features}
      questions={questions}
      media={
        <div className="space-y-4 mb-5" data-service-videos>
          {extraVideos?.map((video) => (
            <LegacyYouTubeCard key={video.id} video={video} className="mx-auto" />
          ))}
        </div>
      }
      related={
        <>
          <section className="mx-auto max-w-5xl px-4 py-7" aria-labelledby="engineering-fields">
            <h2 id="engineering-fields" className="sos-heading mb-5 text-center text-2xl font-bold text-navy sm:text-3xl">
              Engineering Specialties
            </h2>
            <ul className="mx-auto grid max-w-4xl list-disc gap-x-8 gap-y-2 pl-5 text-charcoal marker:text-navy-light sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((field) => <li key={field}>{field}</li>)}
            </ul>
            <p className="mt-4 text-center text-slate-700">
              We also help applicants in other engineering fields.
            </p>
          </section>
          {clientStrip && (
            <ClientSchools image={clientStrip} label="Universities That Have Admitted SOS Clients" />
          )}
          <RelatedServices slug="engineering" links={related} />
        </>
      }
    >
      <SourcePricing
        options={[
          { slug: "college-admissions", label: "Undergraduate and Transfer Pricing" },
          { slug: "graduate-school-application", label: "Master’s and PhD Pricing" },
        ]}
      >
        <div className="mx-auto mt-4 max-w-xl">
          <p className="text-slate-700">
            For undergraduate or transfer applications, select{" "}
            <strong>College, Transfer, and SAT/ACT</strong> on the payment form.
          </p>
          <p className="mt-2 text-slate-700">
            For master’s and PhD applications, select{" "}
            <strong>Graduate and Professional Programs</strong>, then{" "}
            <strong>Graduate School</strong>.
          </p>
          <Link
            href="/payment/#payment-form"
            prefetch={false}
            className="mt-3 inline-flex rounded-full bg-navy px-6 py-3 font-semibold text-white hover:underline"
          >
            Make a Payment
          </Link>
          <p className="mt-3 text-sm text-slate-600">
            For help choosing a service, call <PhoneLink className="underline">310-951-4008</PhoneLink>.
          </p>
        </div>
      </SourcePricing>
    </ServicePageLayout>
  );
}
