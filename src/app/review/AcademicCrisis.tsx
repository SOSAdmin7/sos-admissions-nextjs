import Link from "next/link";
import body from "@/data/academic-crisis-consulting-content.json";
import { SourcePricing } from "@/components/SourcePricing";
import { PhoneHtml } from "@/components/PhoneHtml";
import { PhoneLink } from "@/components/PhoneLink";

export default function AcademicCrisis() {
  return (
    <>
      <section className="border-b border-slate-200 bg-white px-5 py-7 text-navy sm:py-10">
        <div className="mx-auto grid max-w-6xl items-center gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
          <div className="text-center lg:text-left">
            <h1 className="text-balance text-3xl font-bold leading-tight sm:text-5xl">
              Academic Crisis Consulting
            </h1>
            <p className="mx-auto my-4 max-w-lg text-balance text-lg sm:text-xl lg:ml-0">
              Protect your record, navigate the crisis, and continue your education.
            </p>
            <Link href="/contact-us/" className="inline-block rounded-full bg-[#B94224] px-5 py-3 font-semibold text-white hover:bg-[#9b351d]">
              Schedule a Free Initial Consultation
            </Link>
          </div>
          <figure className="mx-auto w-full max-w-xl">
            {[
              { name: "academic-crisis-mobile", layout: "aspect-[4/5] sm:hidden" },
              { name: "academic-crisis", layout: "hidden aspect-video sm:block" },
            ].map(({ name, layout }) => (
              <video
                key={name}
                aria-label="First steps after a notice from your school"
                aria-describedby="crisis-video-caption"
                className={`${layout} w-full rounded-xl border border-slate-200 bg-steel-mist`}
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
                <div className="space-y-2 leading-relaxed">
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
        </div>
      </section>
      <PhoneHtml as="article"
        className="prose prose-slate max-w-4xl px-4 py-8 mx-auto prose-headings:text-navy"
        html={body}
      />
      <p className="mx-auto max-w-4xl px-4 text-slate-700">
        To arrange a paid evaluation, call{" "}
        <PhoneLink className="font-semibold text-navy underline">310-951-4008</PhoneLink>{" "}
        to confirm the fee and get payment instructions.
      </p>
      <SourcePricing slug="academic-crisis-consulting" />
    </>
  );
}
