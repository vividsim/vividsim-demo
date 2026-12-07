import type { Metadata } from "next";
import { BRAND } from "@/config/brand";
export const metadata: Metadata = { title: "Terms of use" };
export default function Terms() {
  return (
    <article>
      <h1 className="t-display" style={{ margin: "16px 0" }}>Terms of use</h1>
      <p>These terms explain how you may use {BRAND.name}. By creating an account you agree to them.</p>
      <h2>Your account</h2><p>Give accurate information and keep your password safe. You are responsible for what happens under your account.</p>
      <h2>Learning content</h2><p>Curriculums, courses, labs and components may be provided by us, by schools, or by other users. Items are labelled Verified, Community or Unverified. Unverified and Community items have not been fully checked by a reviewer, so treat them with care. Do not rely on any simulation for real-world safety decisions.</p>
      <h2>What you share</h2><p>You keep ownership of what you create. When you make something public or share it with a school you give {BRAND.name} permission to host and show it. Only upload material you have the right to share. Official curriculums may only be published by an authorised school representative.</p>
      <h2>AI tutor</h2><p>The AI tutor can make mistakes. It sees the lab you have open to give helpful answers. Check important results against your course material and your lecturer.</p>
      <h2>Not allowed</h2><ul><li>Unlawful, hateful or harassing content.</li><li>Content that infringes someone else's copyright or brand.</li><li>Attempts to break, overload or misuse the service or the AI features.</li></ul>
      <h2>Reports and takedowns</h2><p>Anyone can report content from the report option. If you believe something infringes your rights, email {BRAND.supportEmail} with the details and we will review it promptly.</p>
      <h2>Suspension</h2><p>We may remove content or suspend accounts that break these terms.</p>
      <h2>Changes and contact</h2><p>We may update these terms and will tell you about important changes. Questions: {BRAND.supportEmail}.</p>
    </article>
  );
}
