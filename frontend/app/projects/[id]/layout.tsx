import { ProjectProvider } from "@/components/projects/ProjectProvider";
import { ProjectShell } from "@/components/projects/ProjectShell";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <ProjectProvider projectId={id}>
      <ProjectShell>{children}</ProjectShell>
    </ProjectProvider>
  );
}