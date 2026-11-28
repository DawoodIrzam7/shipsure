"use client";

import dynamic from "next/dynamic";
import { AppShellFallback } from "@/components/layout/AppShellFallback";

const AppShell = dynamic(
  () => import("@/components/layout/AppShell").then((mod) => mod.AppShell),
  {
    ssr: false,
    loading: () => <AppShellFallback />,
  }
);

export function AppShellClient({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}