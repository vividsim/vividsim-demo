import "@/styles/app.css";
import Link from "next/link";
import { BRAND } from "@/config/brand";
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return <div><div className="doc"><Link href="/" className="back">← {BRAND.name}</Link><div className="notice" role="note">Template: have a lawyer review this before launch. It is written in plain language to be edited, not to be used as is.</div>{children}</div></div>;
}
