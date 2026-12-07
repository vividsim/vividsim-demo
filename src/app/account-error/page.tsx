import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/config/brand";
import SignOutButton from "@/components/app/SignOutButton";

export const metadata: Metadata = { title: "Account setup problem" };

export default async function AccountError({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const reason = (await searchParams).reason;
  return (
    <main className="screen" style={{ maxWidth: 480, margin: "0 auto" }}>
      <div className="empty">
        <div className="t-heading">We couldn't load your account</div>
        <p className="t-body t-muted">You are signed in to {BRAND.name}, but your profile could not be found or created. If you run this platform, this usually means the database schema has not been run yet (SETUP.md, part 2) or the Supabase keys point to a different project.</p>
        {reason && <p className="t-caption notice" role="alert">{reason}</p>}
        <div className="row wrap" style={{ justifyContent: "center" }}>
          <Link className="btn btn--soft" href="/home">Try again</Link>
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}