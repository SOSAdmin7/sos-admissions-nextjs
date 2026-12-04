import { NativeAdmissionsForm } from "@/components/NativeAdmissionsForm";
import { formsEnabled } from "@/lib/native-forms/store";
import { pageMetadata } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata({ title: "Client Onboarding", description: "Share your background and admissions goals with the SOS Admissions team.", alternates: { canonical: "https://sosadmissions.com/onboarding/" }, robots: { index: false, follow: true } });
export default function OnboardingPage() {
  return <><section className="border-b border-slate-200 bg-white px-4 py-8 text-center"><h1 className="text-3xl font-bold text-navy">SOS Admissions Preliminary Information Form</h1><p className="mx-auto mt-3 max-w-2xl text-slate-600">Welcome, and thank you for choosing our service! To assist you effectively in the admissions consulting process, please provide your details in the secure form below.</p></section><NativeAdmissionsForm kind="onboarding" available={formsEnabled()} /></>;
}
