import { BRAND } from "@/config/brand";
export default function Suspended() {
  return <main className="auth"><div className="stack"><h1 className="t-title">This account is suspended</h1><p className="t-body t-muted">If you think this is a mistake, contact {BRAND.supportEmail}.</p></div></main>;
}
