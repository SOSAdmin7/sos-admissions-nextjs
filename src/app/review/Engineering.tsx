import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, FileText, MessagesSquare } from "lucide-react";
import { PhoneLink } from "@/components/PhoneLink";

const title = "Engineering Admissions Consulting";

const services = [
  {
    Icon: BookOpen,
    heading: "Choosing an MS program",
    body: "A robotics MS may be listed as part time. If you work until five, a required lab that meets at two on Tuesdays could still rule it out. We help you check the schedule and compare the thesis and coursework options.",
    href: "/graduate-school-application/",
    label: "Graduate applications",
  },
  {
    Icon: FileText,
    heading: "Writing about a team project",
    body: "“We built a robot” leaves the reader guessing about your part in the work. If you spent two weeks figuring out why it kept turning left, tell us about those two weeks. We can help you decide how much of that story belongs in your essay.",
    href: "/personal-statement/",
    label: "Personal statements",
  },
  {
    Icon: MessagesSquare,
    heading: "The PhD interview",
    body: "Bring a paper by a professor you would like to work with. In a practice interview, we might ask which result surprised you. Then we would ask what experiment you would run next and how you would know if it worked.",
    href: "/graduate-school-interview/",
    label: "Interview coaching",
  },
];

export default function EngineeringAdmissions() {
  return (
    <>
      <section className="border-b border-slate-200 bg-steel-mist">
        <div className="mx-auto grid max-w-6xl items-center gap-6 px-5 py-8 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12 lg:py-12">
          <div>
            <h1 className="text-balance text-3xl font-bold leading-tight text-navy sm:text-5xl">{title}</h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate-700">
              Applying for an MS or PhD in engineering? An SOS consultant can help you choose schools and decide which of your projects to write about.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/contact-us/" className="rounded-full bg-[#B94224] px-5 py-3 text-center font-semibold text-white hover:bg-[#9b351d]">
                Free Initial Consultation
              </Link>
              <PhoneLink className="py-2 font-semibold text-navy underline underline-offset-4">310-951-4008</PhoneLink>
            </div>
          </div>
          <Image src="/images/engineering-bridge.svg" width={660} height={412} alt="" unoptimized priority
            className="mx-auto w-full max-w-lg rounded-2xl" />
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <h2 className="mb-5 text-2xl font-bold text-navy sm:text-3xl">How we help with your application</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {services.map(({ Icon, heading, body, href, label }) => (
            <div key={heading} className="flex flex-col rounded-xl border border-slate-200 p-5">
              <Icon className="mb-3 text-navy" size={28} aria-hidden="true" />
              <h3 className="text-xl font-bold text-navy">{heading}</h3>
              <p className="mb-4 mt-2 leading-relaxed text-slate-700">{body}</p>
              <Link href={href} className="mt-auto inline-flex items-center gap-2 font-semibold text-navy underline underline-offset-4">
                {label}<ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-8 sm:px-8">
        <div className="rounded-2xl bg-cream px-6 py-7 sm:px-9">
          <h2 className="text-balance text-2xl font-bold text-navy sm:text-3xl">Can I write about a project that is already on my résumé?</h2>
          <div className="mt-4 grid gap-5 leading-relaxed text-slate-700 md:grid-cols-2 md:gap-10">
            <p>
              Yes. Take a civil engineering senior project. Your résumé might say, “Designed a model footbridge and tested its load capacity.” There is hardly room in that line to mention that the bridge twisted the first time you tested it.
            </p>
            <p>
              If you went back to the lab a month after the course ended, what were you still trying to find out? Start there. You have a chance in your statement of purpose to explain how that question led you to apply for graduate work in structural engineering.
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-10 sm:px-8">
        <h2 className="text-2xl font-bold text-navy sm:text-3xl">What to bring to your consultation</h2>
        <p className="mt-3 max-w-3xl leading-relaxed text-slate-700">
          If you have a school in mind, have the program’s application instructions handy when you call. Still deciding where to apply? Tell us a little about your background and what you hope to do with the degree.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 font-semibold text-navy underline-offset-4">
          <Link className="underline" href="/contact-us/">Schedule a Free Initial Consultation</Link>
          <Link className="underline" href="/graduate-school-application/#pricing">Graduate school pricing</Link>
          <Link className="underline" href="/phd-application-consulting/">PhD admissions</Link>
        </div>
        <details className="mt-5 max-w-3xl rounded-lg border border-amber-300 bg-amber-50 p-4 text-slate-800">
          <summary className="cursor-pointer font-semibold">Review the live order form · Do not pay</summary>
          <p className="my-3">
            Wufoo currently shows older graduate prices. Please do not submit an order or payment during this review.
          </p>
          <p className="mb-3">
            For an engineering application, look under <strong>Graduate and Professional Programs</strong>, then <strong>Graduate School</strong>.
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-3 font-semibold text-navy underline-offset-4">
            <Link href="/get-started/" prefetch={false} className="underline">SOS Admissions Order Form</Link>
            <Link href="/payment/#payment-form" prefetch={false} className="underline">Review payment options</Link>
          </div>
        </details>
        <p className="mt-5 text-slate-700">
          Applying for a bachelor’s degree? Visit <Link href="/college-admissions/" className="font-semibold text-navy underline underline-offset-4">College Admissions</Link>.
        </p>
      </section>
    </>
  );
}
