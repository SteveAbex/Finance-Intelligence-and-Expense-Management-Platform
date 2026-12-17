import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-8 text-lg font-semibold tracking-tight">
        Finance <span className="text-accent">Intelligence</span>
      </Link>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}
