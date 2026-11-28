"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: "◫" },
  { href: "/projects", label: "Projects", icon: "◎" },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="app-canvas min-h-screen lg:flex" suppressHydrationWarning>
      <aside
        suppressHydrationWarning
        className="relative flex flex-col border-b border-[var(--sidebar-border)] bg-[var(--sidebar)] text-white lg:min-h-screen lg:w-[17.5rem] lg:border-b-0 lg:border-r"
      >
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-cyan-500/10 via-transparent to-indigo-600/10"
          aria-hidden
        />
        <div className="relative border-b border-[var(--sidebar-border)] px-6 py-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-cyan-600 text-lg font-bold text-white shadow-lg shadow-cyan-500/30">
              S
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">ShipSure</div>
              <p className="text-[11px] font-medium uppercase tracking-widest text-cyan-400/90">
                Delivery assurance
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-400">
            Analyze. Validate. Ship Confidently.
          </p>
        </div>

        <nav className="relative space-y-1 px-4 py-5">
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          {nav.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 ${
                  active ? "nav-pill-active" : "nav-pill"
                }`}
              >
                <span className="text-base opacity-80" aria-hidden>
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

      </aside>

      <main className="relative flex-1 px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}