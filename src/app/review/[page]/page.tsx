import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import AcademicCrisis from "../AcademicCrisis";
import Engineering from "../Engineering";
import { acceptsPreview } from "../access";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await params;
  return {
    title: page === "engineering" ? "Engineering Admissions Consulting" : "Academic Crisis Consulting",
    robots: { index: false, follow: false, noarchive: true, nosnippet: true },
    referrer: "no-referrer",
    openGraph: null,
    twitter: null,
  };
}

export default async function Preview({ params }: Props) {
  const { page } = await params;
  const code = (await cookies()).get("sos_review")?.value;
  if (!acceptsPreview(page, code)) notFound();
  return page === "engineering" ? <Engineering /> : <AcademicCrisis />;
}
