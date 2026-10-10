import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <p className="text-sm text-muted">404 · Page not found</p>
      <h1 className="mt-3 font-editorial text-4xl">
        Let’s get back to the booth.
      </h1>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-11 items-center rounded-full bg-primary px-6 text-surface"
      >
        Back to overview
      </Link>
    </main>
  );
}
