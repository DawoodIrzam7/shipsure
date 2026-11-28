import { CommitmentDetails } from "@/components/commitments/CommitmentDetails";

export default async function CommitmentPage({
  params,
}: {
  params: Promise<{ id: string; cid: string }>;
}) {
  const { id, cid } = await params;
  return (
    <CommitmentDetails
      projectId={id}
      commitmentId={decodeURIComponent(cid)}
    />
  );
}