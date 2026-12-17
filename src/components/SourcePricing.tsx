import { PhoneLink } from "@/components/PhoneLink";
import sourcePages from "@/data/wordpress-services.json";
import Link from "next/link";
export interface SourcePage {
  sourceUrl: string;
  sourceId: number;
  modified: string;
  sourceHash: string;
  intro: string;
  features: string[];
  pricingTables: { title: string; rows: string[][] }[];
  terms: string[];
}
export const sourceData = sourcePages as Record<string, SourcePage>;
function PricingNote({ text }: { text: string }) {
  return text.split(/(310-951-4008|Purchase college or transfer services)/g).map((part, index) => {
    if (part === "310-951-4008") {
      return <PhoneLink key={index} href="tel:+13109514008" className="underline">{part}</PhoneLink>;
    }
    if (part === "Purchase college or transfer services") {
      return <Link key={index} href="/payment/#payment-form" className="underline">{part}</Link>;
    }
    return part;
  });
}
function PricingTables({ page }: { page: SourcePage }) {
  return (
    <>
      {page.pricingTables.map((table, i) => (
        <div
          key={i}
          className="sos-pricing mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white"
        >
          {table.title !== "Services and Pricing" && (
            <h3 className="font-bold text-xl text-navy px-5 py-4 bg-white border-b border-slate-200">
              {table.title}
            </h3>
          )}
          <table className="w-full text-left table-fixed">
            <colgroup>
              <col className="w-[62%]" />
              <col className="w-[38%]" />
            </colgroup>
            <caption className="sr-only">{table.title}</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Price</th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, j) =>
                row.length === 1 ? (
                  <tr key={j}>
                    <td
                      colSpan={2}
                      className="px-4 py-4 text-sm leading-relaxed bg-white text-charcoal border-t border-slate-200"
                    >
                      <PricingNote text={row[0]} />
                    </td>
                  </tr>
                ) : (
                  <tr key={j} className="border-t border-slate-100">
                    <th
                      scope="row"
                      className="w-[62%] px-4 py-4 font-medium text-sm sm:text-base text-navy align-top break-words"
                    >
                      {row[0]}
                    </th>
                    <td className="px-4 py-4 text-sm sm:text-base font-semibold text-navy align-top break-words whitespace-pre-line">
                      {row.slice(1).join(" ")}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      ))}
      {page.terms.map((term, i) => (
        <p key={i} className="text-sm text-slate-600 my-3 leading-relaxed">
          {term}
        </p>
      ))}
    </>
  );
}

type PricingOption = { slug: keyof typeof sourcePages; label: string };
type PricingProps = { children?: React.ReactNode } & (
  | { slug: string; options?: never }
  | { options: [PricingOption, ...PricingOption[]]; slug?: never }
);

export function SourcePricing({ slug, options, children }: PricingProps) {
  const page = options ? undefined : sourceData[slug];
  const consultationOnly = !options &&
    ["academic-crisis-consulting", "general-nursing", "sat-act-preparation"].includes(slug);
  if (!options && !page?.pricingTables.length)
    return (
      <section id="pricing" className="py-10 px-4 bg-white text-center">
        <h2 className="text-3xl font-bold text-navy mb-3">
          Discuss Your Services
        </h2>
        <p className="max-w-2xl mx-auto">
          Call{" "}
          <PhoneLink className="underline" href="tel:+13109514008">
            310-951-4008
          </PhoneLink>{" "}
          for help choosing a service or questions about your payment.
        </p>
      </section>
    );
  return (
    <section id="pricing" className="py-10 px-4 sm:px-6 bg-white">
      <div className="max-w-5xl mx-auto">
        <h2 className="sos-heading text-3xl font-bold text-navy mb-6 text-center">
          Services and Pricing
        </h2>
        {options ? options.map((option) => (
          <details key={option.slug} className="mb-3 rounded-xl border border-slate-200 bg-white">
            <summary className="cursor-pointer rounded-xl bg-steel-mist px-4 py-4 font-semibold text-navy sm:text-lg">
              {option.label}
            </summary>
            <div className="px-2 pt-3 sm:px-4">
              <PricingTables page={sourceData[option.slug]} />
            </div>
          </details>
        )) : page && <PricingTables page={page} />}
        <div className="mt-6 text-center">
          <Link
            href={consultationOnly ? "/contact-us/" : "/get-started/"}
            className="inline-flex rounded-full bg-[#C94D2B] text-white font-semibold px-6 py-3"
          >
            {consultationOnly
              ? "Schedule a Free Initial Consultation"
              : "SOS Admissions Order Form"}
          </Link>
          {children ?? (
            <p className="text-sm text-slate-600 mt-3">
              For help choosing a service, call{" "}
              <PhoneLink href="tel:+13109514008" className="underline">310-951-4008</PhoneLink>.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
