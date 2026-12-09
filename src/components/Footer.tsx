import { PhoneLink } from "@/components/PhoneLink";
import Link from "next/link";
import { Phone, Mail, MapPin } from "lucide-react";

export default function Footer() {
  return (
    <footer className="bg-navy-deep text-white pt-16 pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 mb-12">
          {/* Programs */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-5">
              Programs
            </h3>
            <ul className="space-y-3">
              {[
                { label: "College Admissions", href: "/college-admissions" },
                {
                  label: "Graduate School",
                  href: "/graduate-school-application",
                },
                {
                  label: "Medical School",
                  href: "/medical-school-application",
                },
                { label: "Medical Residency", href: "/medical-residency" },
                { label: "Law School", href: "/law-school-application" },
                { label: "MBA", href: "/mba" },
                { label: "Dental School", href: "/dental-school-application" },
                { label: "Private School", href: "/private-school-admissions" },
              ].map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-white hover:text-white transition-colors text-sm"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-5">
              Services
            </h3>
            <ul className="space-y-3">
              {[
                { label: "Personal Statement", href: "/personal-statement" },
                { label: "Interview Coaching", href: "/college-interviews" },
                {
                  label: "International Students",
                  href: "/international-students",
                },
                { label: "College Transfers", href: "/college-transfers" },
              ].map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-white hover:text-white transition-colors text-sm"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-5">
              Company
            </h3>
            <ul className="space-y-3">
              {[
                { label: "About Us", href: "/about-us" },
                { label: "Testimonials", href: "/client-testimonials" },
                { label: "Blog", href: "/blog" },
                { label: "FAQ", href: "/faq" },
                { label: "Contact", href: "/contact-us" },
                { label: "Privacy Policy", href: "/privacy-policy" },
                { label: "中文服务", href: "/china" },
              ].map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-white hover:text-white transition-colors text-sm"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white mb-5">
              Get In Touch
            </h3>
            <div className="space-y-4">
              <PhoneLink
                href="tel:+13109514008"
                className="flex items-center gap-3 text-white hover:text-white transition-colors"
              >
                <Phone size={16} className="text-[#E8613C] flex-shrink-0" />
                <span className="text-sm">(310) 951-4008</span>
              </PhoneLink>
              <div className="flex items-center gap-3 text-white">
                <MapPin size={16} className="text-[#E8613C] flex-shrink-0" />
                <span className="text-sm">
                  Beverly Hills &amp; Los Angeles, CA
                </span>
              </div>

              {/* Social Links */}
              <div className="flex gap-4 pt-2">
                <a
                  href="https://www.linkedin.com/company/sos-admissions/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white hover:text-white transition-colors"
                  aria-label="LinkedIn"
                >
                  <svg
                    className="w-5 h-5"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </a>
                <a
                  href="https://www.facebook.com/SOS-Admissions-270199346720032/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white hover:text-white transition-colors"
                  aria-label="Facebook"
                >
                  <svg
                    className="w-5 h-5"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                </a>
                <a
                  href="https://www.youtube.com/channel/UCTSIQyJw3qq56Icoh_1pP1g"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white hover:text-white transition-colors"
                  aria-label="YouTube"
                >
                  <svg
                    className="w-5 h-5"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Service Locations */}
        <div className="border-t border-gray-700 pt-8 mb-8">
          <p className="text-white text-sm text-center">
            Serving students in Los Angeles, San Francisco, Las Vegas,
            Vancouver, Chicago, Seattle, Denver, New Orleans, Philadelphia, San
            Diego, Montreal, Houston, Toronto, Miami, Pittsburgh, Washington
            D.C., St. Louis, New York, Phoenix, Boston, Dallas, and worldwide
            via video conferencing.
          </p>
        </div>

        <div id="visit-history-settings" />

        {/* Bottom Bar */}
        <div className="border-t border-gray-700 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-white text-sm">
            &copy; 1998 to 2026 SOS Admissions. All rights reserved.
          </p>
          <div className="flex gap-6 text-sm">
            <Link
              href="/privacy-policy"
              className="text-white hover:text-white transition-colors"
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
