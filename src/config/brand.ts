/**
 * SINGLE SOURCE OF TRUTH FOR THE PLATFORM NAME.
 * Change `name` here and everything in the app updates.
 * The setup guide (docs/SETUP.md, section "Rename the platform") lists the few
 * places outside this file that also carry the name (package.json, README,
 * metadata in public/, Supabase email templates, domain).
 */
export const BRAND = {
  name: "VividSim",
  tagline: "Learn engineering by building it in 3D.",
  shortDescription:
    "Turn what you learn in class into parts you can place, connect, measure, break and rebuild.",
  supportEmail: "support@example.com",
  institutionPlaceholder: "[Institution]",
  legal: {
    termsUrl: "/legal/terms",
    privacyUrl: "/legal/privacy",
  },
} as const;
