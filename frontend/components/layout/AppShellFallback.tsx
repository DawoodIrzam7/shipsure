export function AppShellFallback() {
  return (
    <div className="app-canvas min-h-screen lg:flex">
      <aside className="bg-[var(--sidebar)] lg:min-h-screen lg:w-[17.5rem]">
        <div className="px-6 py-8">
          <div className="h-11 w-11 animate-pulse rounded-xl bg-slate-700" />
        </div>
      </aside>
      <main className="flex-1 px-8 py-10">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-48 animate-pulse rounded-2xl bg-slate-200/80" />
        </div>
      </main>
    </div>
  );
}