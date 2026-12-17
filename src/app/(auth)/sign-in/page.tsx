import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  "signed-out": "You have been signed out.",
  "signed-out-everywhere": "You have been signed out on all devices.",
  "account-deleted": "Your account and data have been deleted.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const notice = typeof sp.notice === "string" ? NOTICES[sp.notice] : undefined;
  return (
    <Card>
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Welcome back.</p>
      {sp.error === "link-expired" && (
        <div className="mb-4"><Alert tone="error">That link is invalid or has expired. Sign in, or request a new link.</Alert></div>
      )}
      <SignInForm next={next} notice={notice} />
      <p className="mt-6 text-center text-sm text-muted">
        New here? <Link href="/sign-up" className="font-medium text-accent hover:underline">Create an account</Link>
      </p>
    </Card>
  );
}
