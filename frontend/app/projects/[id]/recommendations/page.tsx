"use client";

import { use } from "react";
import { RecommendationsView } from "@/components/recommendations/RecommendationsView";

export default function RecommendationsPage({
  searchParams,
}: {
  searchParams: Promise<{ commitment?: string }>;
}) {
  const { commitment } = use(searchParams);
  return <RecommendationsView key={commitment ?? "all"} initialCommitment={commitment} />;
}
