import { NativeAdmissionsForm } from "@/components/NativeAdmissionsForm";
import { formsEnabled } from "@/lib/native-forms/store";
import { pageMetadata } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata({ title: "New Customer", description: "Share your admissions goals and contact information before continuing to payment.", alternates: { canonical: "https://sosadmissions.com/newcustomer/" }, robots: { index: false, follow: true } });
export default function NewCustomerPage() {
  return <><section className="border-b border-slate-200 bg-white px-4 py-8 text-center"><h1 className="text-3xl font-bold text-navy">SOS Admissions Ordering Form</h1><p className="mx-auto mt-3 max-w-2xl text-slate-600">Share your contact details and admissions goals, then continue to the secure payment page.</p></section><NativeAdmissionsForm kind="ordering" available={formsEnabled()} /></>;
}
