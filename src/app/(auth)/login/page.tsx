import { Suspense } from "react";
import type { Metadata } from "next";
import AuthForm from "@/components/app/AuthForm";
export const metadata: Metadata = { title: "Log in" };
export default function Page() { return <Suspense><AuthForm mode="login" /></Suspense>; }
