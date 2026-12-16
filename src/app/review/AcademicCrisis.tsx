import { PhoneLink } from "@/components/PhoneLink";
import { ServicePageLayout } from "@/components/ServicePageTemplate";
import { SourcePricing } from "@/components/SourcePricing";

const features = [
  "Academic Misconduct and Plagiarism Allegations",
  "Written Responses to Conduct and Professionalism Complaints",
  "Academic Probation, Suspension and Dismissal",
  "Disciplinary Hearing Preparation",
  "Academic Appeals and Reconsideration Requests",
  "Medical Residency Dismissal and Nonrenewal",
  "Withdrawal, Transfer and Reapplication",
  "Character and Fitness Disclosures for Schools and Licensing Boards",
];

const outcomes = [
  {
    title: "Medical School Transfer",
    text: "A medical student facing dismissal worked with us on a plan that allowed the school to record a voluntary withdrawal. The student later transferred to another medical school.",
  },
  {
    title: "Doctoral Program Transfer",
    text: "After a dismissal, a doctoral student came to us for help with transfer applications. The student enrolled at another institution and completed the doctorate.",
  },
  {
    title: "Law School Admission",
    text: "We helped an applicant explain a prior misdemeanor in a character and fitness statement. Several law schools admitted the applicant, who later used the statement during the bar licensing process.",
  },
  {
    title: "Nursing School Examination",
    text: "A university accused a nursing student of having someone else take an exam. We helped the student prepare a response. The university cleared the student to continue in the program.",
  },
  {
    title: "CRNA Applications",
    text: "SOS Admissions helped a nurse in recovery from addiction apply to nurse anesthesia (CRNA) programs. The client’s nursing license had previously been revoked, but the client had completed five years of remediation and returned to good standing with the nursing board before receiving our application assistance.",
  },
  {
    title: "Medical Residency",
    text: "We helped a medical resident facing professionalism concerns apply to other residency programs. The resident continued training in another program.",
  },
];

const questions = [
  {
    question: "Should I call before I respond to my school?",
    answer: "Yes, whenever possible. Have the notice handy when you call. Tell us which school and program you attend, what the school has asked you to do and when your response is due.",
  },
  {
    question: "What is the difference between the Free Initial Consultation and the paid evaluation?",
    answer: "During the Free Initial Consultation, we discuss your situation, your deadline and how we can help. The paid evaluation includes an advance review of key documents, a strategy session of up to 90 minutes and a written plan.",
  },
  {
    question: "What should I have ready for the evaluation?",
    answer: "Save the original notice, the policy your school cites and any correspondence about the matter. Write down the dates of the events in order. We review the documents and deadlines with you, discuss your goals and recommend the next steps.",
  },
  {
    question: "Can you help me prepare for a disciplinary hearing?",
    answer: "Yes. We review the allegations, the school’s policy and your account of what happened. We can help you organize your records, prepare a written response and practice answering questions in a mock hearing. We do not help clients fabricate evidence or make false statements.",
  },
  {
    question: "Can you help after I have already been dismissed?",
    answer: "Yes. We can review your options for an appeal or reconsideration. If you plan to apply elsewhere, we can help you explain your academic record, a gap in your education or the circumstances of your departure.",
  },
  {
    question: "Can you guarantee that I will stay in my program?",
    answer: "No. Your school makes that decision. We help you prepare an accurate account of what happened and present the facts that support your request.",
  },
  {
    question: "Is my information confidential?",
    answer: "We limit access to the consultants working on your case. Please wait until you have completed intake and received instructions from our team before sending sensitive documents.",
  },
  {
    question: "Does SOS Admissions provide legal representation?",
    answer: "No. We provide educational consulting. We do not give legal advice or represent clients as attorneys. Consult a qualified attorney about criminal, civil, immigration, licensing or other legal issues. We do not provide special education services, including representation for IEPs, 504 plans or disability accommodations.",
  },
];

function CrisisVideo() {
  return (
    <figure className="mx-auto mb-5 max-w-xs sm:max-w-3xl" data-service-videos>
      {[
        { name: "academic-crisis-mobile", layout: "aspect-[4/5] sm:hidden" },
        { name: "academic-crisis", layout: "hidden aspect-video sm:block" },
      ].map(({ name, layout }) => (
        <video
          key={name}
          aria-label="First steps after a notice from your school"
          aria-describedby="crisis-video-caption"
          className={`${layout} w-full rounded-2xl border border-slate-200 bg-steel-mist shadow-lg`}
          controls
          playsInline
          preload="none"
          poster={`/videos/${name}.webp`}
          src={`/videos/${name}.mp4`}
        />
      ))}
      <figcaption id="crisis-video-caption" className="mt-2 text-sm text-slate-700">
        <details>
          <summary className="cursor-pointer py-2 font-semibold text-navy">
            Read the transcript · 42-second silent video
          </summary>
          <div className="mx-auto max-w-prose space-y-2 text-left leading-relaxed">
            <p>A notice from your school? Before you reply, check what the school is asking you to do.</p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>Start with the deadline. Write down when your reply is due and the date of any hearing.</li>
              <li>Keep the originals. Save the notice, the policy it cites and the emails about your case.</li>
              <li>Put events in order. List what happened and when. Mark anything you need to verify.</li>
              <li>Practice your response. We can help you explain the facts and rehearse hearing questions.</li>
            </ol>
            <p>Free Initial Consultation. Tell us your school, the issue and the next deadline. A detailed case evaluation is a separate paid service.</p>
          </div>
          <a href="/videos/academic-crisis.mp4" download className="mt-2 inline-block underline">Download the video</a>
        </details>
      </figcaption>
    </figure>
  );
}

export default function AcademicCrisis() {
  return (
    <ServicePageLayout
      title="Academic Crisis Consulting"
      media={<CrisisVideo />}
      intro="SOS Admissions helps students and medical residents respond to allegations of academic misconduct, prepare for disciplinary hearings and appeal dismissals. We work with students in high school, college, graduate school and professional programs."
      features={features}
      questions={questions}
      closing="Discuss your situation with an academic crisis consultant."
      featureNote={
        <div className="sos-panel mt-6 rounded-xl border border-slate-200 p-5">
          <h2 className="mb-2 text-xl font-bold text-navy">Do you have a deadline or a hearing date?</h2>
          <p>
            Call <PhoneLink className="font-semibold text-navy underline">310-951-4008</PhoneLink>{" "}
            before you respond, if possible. Tell us when your reply is due or when you are scheduled to meet with the school.
          </p>
        </div>
      }
    >
      <SourcePricing slug="academic-crisis-consulting">
        <p className="mx-auto mt-4 max-w-xl text-slate-700">
          To arrange a paid evaluation, call{" "}
          <PhoneLink className="font-semibold text-navy underline">310-951-4008</PhoneLink>{" "}
          to confirm the fee and get payment instructions.
        </p>
      </SourcePricing>
      <section className="mx-auto max-w-5xl px-4 py-9">
        <h2 className="sos-heading mb-5 text-center text-3xl font-bold text-navy">Selected Client Outcomes</h2>
        <p className="mx-auto mb-6 max-w-3xl text-center text-slate-700">
          These examples are anonymous. Each school makes its own decisions based on the circumstances and its policies. We cannot guarantee the same outcome in another case.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {outcomes.map(({ title, text }) => (
            <article key={title} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-2 text-xl font-bold text-navy">{title}</h3>
              <p className="leading-relaxed text-slate-700">{text}</p>
            </article>
          ))}
        </div>
      </section>
    </ServicePageLayout>
  );
}
