import type { Metadata } from "next";
import ResetPasswordForm from "@/components/app/ResetPasswordForm";

export const metadata: Metadata = { title: "Set a new password" };
export default function ResetPassword() { return <ResetPasswordForm />; }