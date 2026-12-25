import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StudioWorkbench } from "@/components/studio/StudioWorkbench";
import { getCurriculum } from "@/lib/content";
import { getExerciseStudioBundle } from "@/lib/studio-content";

interface StudioExercisePageProps {
  params: Promise<{
    project: string;
    exercise: string;
  }>;
}

export function generateStaticParams() {
  const curriculum = getCurriculum();
  return curriculum.exercises.map((ex) => ({
    project: ex.project_id,
    exercise: ex.slug,
  }));
}

export async function generateMetadata({
  params,
}: StudioExercisePageProps): Promise<Metadata> {
  const { project, exercise } = await params;
  const bundle = getExerciseStudioBundle(project, exercise);
  if (!bundle) {
    return { title: "Studio Exercise Not Found" };
  }
  return {
    title: `${bundle.exercise.title} — Focus Studio`,
    description: bundle.exercise.prompt_summary,
  };
}

export default async function StudioExercisePage({
  params,
}: StudioExercisePageProps) {
  const { project, exercise } = await params;
  const bundle = getExerciseStudioBundle(project, exercise);

  if (!bundle) {
    notFound();
  }

  return <StudioWorkbench bundle={bundle} />;
}
