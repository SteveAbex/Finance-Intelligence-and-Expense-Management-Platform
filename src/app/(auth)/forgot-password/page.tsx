import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";
import { ForgotPasswordForm } from "../forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <Card>
      <h1 className="text-xl font-semibold">Reset your password</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Enter your email and we will send you a reset link.</p>
      <ForgotPasswordForm />
      <p className="mt-6 text-center text-sm"><Link href="/sign-in" className="font-medium text-accent hover:underline">Back to sign in</Link></p>
    </Card>
  );
}
