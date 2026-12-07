import Link from "next/link";
import "@/styles/app.css";
import { BRAND } from "@/config/brand";

/** Landing: one screen, one promise, over a calm 3D-style stage (pure SVG, no WebGL needed). */
export default function Landing() {
  return (
    <main className="hero">
      <svg className="hero__scene" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="g" cx="50%" cy="38%" r="60%"><stop offset="0" stopColor="#323846" /><stop offset="1" stopColor="#20242c" /></radialGradient>
          <linearGradient id="gold" x1="0" x2="1"><stop offset="0" stopColor="#ffd54f" stopOpacity="0" /><stop offset="1" stopColor="#ffd54f" /></linearGradient>
        </defs>
        <rect width="400" height="800" fill="url(#g)" />
        <g stroke="#3a4150" strokeWidth="1" fill="none">{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M ${-40 + i * 60} 560 L ${200 + (i - 4) * 14} 330`} />)}{Array.from({ length: 6 }, (_, i) => <path key={`h${i}`} d={`M 20 ${560 - i * 40} L 380 ${560 - i * 40}`} />)}</g>
        <path d="M70 400 C 120 330, 180 470, 240 400 S 330 340, 350 410" stroke="#d9d4c9" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M70 400 C 120 330, 180 470, 240 400 S 330 340, 350 410" stroke="url(#gold)" strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="2 18" />
        <rect x="150" y="360" width="64" height="26" rx="6" fill="#c9a27a" /><rect x="150" y="360" width="64" height="26" rx="6" fill="none" stroke="#fff" strokeOpacity=".2" />
        <circle cx="305" cy="385" r="17" fill="#ff5a4d" /><circle cx="305" cy="385" r="34" fill="#ff5a4d" opacity=".18" />
        <circle cx="84" cy="405" r="18" fill="#2878aa" /><rect x="62" y="396" width="44" height="30" rx="8" fill="#2878aa" opacity=".0" />
      </svg>
      <div className="hero__brand">{BRAND.name}</div>
      <div className="hero__body">
        <h1 className="t-display">{BRAND.tagline}</h1>
        <p className="t-body">{BRAND.shortDescription}</p>
        <div className="stack-sm" style={{ marginTop: 8 }}>
          <Link className="btn btn--primary btn--block" href="/signup">Sign up</Link>
          <Link className="btn btn--block" style={{ background: "rgba(255,255,255,.12)", color: "#fff" }} href="/login">Log in</Link>
          <Link className="btn btn--ghost btn--block" style={{ color: "#fff" }} href="/demo">Try a demo lab without an account</Link>
        </div>
      </div>
    </main>
  );
}
