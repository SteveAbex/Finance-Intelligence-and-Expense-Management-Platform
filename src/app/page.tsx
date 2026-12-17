import Link from "next/link";

export default function LandingPage() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4">
      <header className="flex items-center justify-between py-5">
        <span className="font-semibold tracking-tight">Finance <span className="text-accent">Intelligence</span></span>
        <nav className="flex gap-2 text-sm">
          <Link href="/sign-in" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-2">Sign in</Link>
          <Link href="/sign-up" className="rounded-lg bg-accent px-3 py-2 font-semibold text-white dark:text-black">Get started</Link>
        </nav>
      </header>
      <section className="flex flex-1 flex-col justify-center py-16">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Know where every naira goes.</h1>
        <p className="mt-4 max-w-xl text-lg text-muted">
          Record income and spending in seconds, see clear reports, and get practical advice built on your own numbers, never guesses.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/sign-up" className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 font-semibold text-white dark:text-black">Create a free account</Link>
          <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-lg border border-border px-5 font-semibold">Sign in</Link>
        </div>
        <ul className="mt-14 grid gap-4 sm:grid-cols-3">
          {[
            ["Private by default", "Your records are isolated to your account. Staff see only anonymous totals."],
            ["Accurate", "Transfers, savings and loan repayments are never counted as spending."],
            ["Works anywhere", "Phone, tablet or laptop, in any currency you use."],
          ].map(([t, b]) => (
            <li key={t} className="rounded-xl border border-border bg-surface p-5">
              <p className="font-semibold">{t}</p>
              <p className="mt-1 text-sm text-muted">{b}</p>
            </li>
          ))}
        </ul>
      </section>
      <footer className="flex gap-4 py-6 text-sm text-muted">
        <Link href="/privacy" className="hover:text-text">Privacy</Link>
        <Link href="/terms" className="hover:text-text">Terms</Link>
      </footer>
    </main>
  );
}
