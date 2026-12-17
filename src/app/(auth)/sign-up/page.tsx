import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <Card>
      <h1 className="text-xl font-semibold">Create your account</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Free to start. Your financial data stays private to you.</p>
      <SignUpForm />
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account? <Link href="/sign-in" className="font-medium text-accent hover:underline">Sign in</Link>
      </p>
    </Card>
  );
}
