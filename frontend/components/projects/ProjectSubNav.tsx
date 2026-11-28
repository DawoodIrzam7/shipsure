"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useProject } from "@/components/projects/ProjectProvider";

export function ProjectSubNav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { analysis } = useProject();

  const links = [
    { href: `/projects/${projectId}`, label: "Overview" },
    { href: `/projects/${projectId}/upload`, label: "Upload" },
    { href: `/projects/${projectId}/agents`, label: "Run analysis", highlight: true },
    ...(analysis?.ledger.length
      ? [
          { href: `/projects/${projectId}/ledger`, label: "Commitments", highlight: false },
          {
            href: `/projects/${projectId}/recommendations`,
            label: "Recommendations",
            highlight: false,
          },
        ]
      : []),
  ];

  return (
    <nav className="scrollbar-thin flex gap-1 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 p-1.5 shadow-sm backdrop-blur-sm">
      {links.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition ${
              active
                ? "bg-slate-900 text-white shadow-md"
                : "highlight" in item && item.highlight
                  ? "bg-cyan-50 text-cyan-900 ring-1 ring-cyan-200 hover:bg-cyan-100"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
