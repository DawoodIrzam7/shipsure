"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-50 font-sans text-slate-900">
        <div className="mx-auto max-w-lg space-y-4 p-8">
          <h1 className="text-xl font-bold">ShipSure</h1>
          <p className="text-sm text-slate-600">
            {error.message || "The application encountered an error."}
          </p>
          <button
            type="button"
            className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium text-white"
            onClick={() => reset()}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}