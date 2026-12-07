import type { Metadata } from "next";
import { BRAND } from "@/config/brand";
export const metadata: Metadata = { title: "Privacy policy" };
export default function Privacy() {
  return (
    <article>
      <h1 className="t-display" style={{ margin: "16px 0" }}>Privacy policy</h1>
      <p>{BRAND.name} handles your personal data in line with the Nigeria Data Protection Act (NDPA) and other rules that apply where you live.</p>
      <h2>What we collect</h2><ul><li>Account details: name, email, and your sign-in method.</li><li>Learning profile you choose to give: school, faculty, department, level, interests.</li><li>Your learning activity: labs, scenes, readings, progress, XP and streaks.</li><li>Content you create or upload.</li></ul>
      <h2>Why we use it</h2><p>To run your account, save your work, personalise what you see, and keep the platform safe. Our legal basis is your consent and the need to provide the service you asked for.</p>
      <h2>AI features</h2><p>When you use the tutor, component generation or curriculum reading, the relevant lab data or text you provide is sent to our AI provider to produce an answer. We minimise it: your name, email and school are not included. We choose settings that stop the provider training on your data where the provider allows this. Free tiers of some providers may use data to improve their products; we will tell you before any change to this.</p>
      <h2>Who sees it</h2><p>Your scenes and progress are private to you. Creators see only totals for their curriculums, not individual learners. Public items show the author's name and can be reported.</p>
      <h2>Where it is stored</h2><p>Data is stored with our service providers (database, file storage and hosting). Some may be outside Nigeria; we choose providers with appropriate safeguards.</p>
      <h2>Your rights</h2><p>You can access, correct, export or delete your data, and withdraw consent, from Settings or by emailing {BRAND.supportEmail}. You may also complain to the Nigeria Data Protection Commission.</p>
      <h2>Retention</h2><p>We keep data while your account is active and delete it when you delete your account, except where the law requires us to keep it.</p>
      <h2>Contact</h2><p>{BRAND.supportEmail}</p>
    </article>
  );
}
