import Link from "next/link";
import { ClientSchools } from "@/components/ClientSchools";
import { LegacyYouTubeCard } from "@/components/LegacyMedia";
import { PhoneLink } from "@/components/PhoneLink";
import { RelatedServices } from "@/components/RelatedServices";
import { ServicePageLayout } from "@/components/ServicePageTemplate";
import { SourcePricing } from "@/components/SourcePricing";
import { faqItems } from "@/data/faqs";
import { getLegacyServiceAssets } from "@/lib/legacyAssets";

const features = [
  "Engineering Program Selection",
  "Master’s and PhD Application Planning",
  "Personal Statements and Statements of Purpose",
  "Research and Thesis Proposals",
  "Supplemental Application Essays",
  "Academic Resumes and CVs",
  "Letters of Recommendation",
  "Graduate School Interview Coaching",
];

const related = [
  { label: "Graduate School Admissions", href: "/graduate-school-application/" },
  { label: "PhD Admissions", href: "/phd-application-consulting/" },
  { label: "Graduate School Interviews", href: "/graduate-school-interview/" },
  { label: "Personal Statements", href: "/personal-statement/" },
  { label: "Letters of Recommendation", href: "/letters-of-recommendation/" },
  { label: "Undergraduate Admissions", href: "/college-admissions/" },
];

const questions = [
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
      title="Engineering Admissions Consulting"
      intro="Our graduate school admissions consultants help students and working engineers apply to master’s and PhD programs in engineering. We can help you select schools, prepare your statement of purpose and research proposal, and practice for admissions interviews."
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
          {clientStrip && (
            <ClientSchools image={clientStrip} label="Universities That Have Admitted SOS Clients" />
          )}
          <RelatedServices slug="engineering" links={related} />
        </>
      }
    >
      <SourcePricing slug="graduate-school-application">
        <div className="mx-auto mt-4 max-w-xl">
          <p className="text-slate-700">
            To pay for engineering admissions consulting, select{" "}
            <strong>Graduate and Professional Programs</strong>, then{" "}
            <strong>Graduate School</strong> on the payment form.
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
