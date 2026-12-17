import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "Check your email" };

export default async function CheckEmailPage({ searchParams }: PageProps<"/check-email">) {
  const { reason } = await searchParams;
  const reset = reason === "reset";
  return (
    <Card>
      <h1 className="text-xl font-semibold">Check your email</h1>
      <p className="mt-2 text-sm text-muted">
        {reset
          ? "If an account exists for that email, we have sent a link to reset your password. It expires in one hour."
          : "We have sent a confirmation link to your email. Open it to activate your account and start setting up."}
      </p>
      <p className="mt-6 text-sm"><Link href="/sign-in" className="font-medium text-accent hover:underline">Back to sign in</Link></p>
    </Card>
  );
}
