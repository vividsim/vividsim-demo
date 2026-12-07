import type { Metadata } from "next";
import DemoClient from "./DemoClient";
export const metadata: Metadata = { title: "Try a demo lab" };
export default function DemoPage() { return <DemoClient />; }
