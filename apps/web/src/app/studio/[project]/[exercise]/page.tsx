import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StudioWorkbench } from "@/components/studio/StudioWorkbench";
import {
  getLiveCurriculum,
  getLiveExerciseStudioBundle,
} from "@/lib/curriculum-service";

export const revalidate = 60;
export const dynamicParams = true;

interface StudioExercisePageProps {
  params: Promise<{
    project: string;
    exercise: string;
  }>;
}

export async function generateStaticParams() {
  const curriculum = await getLiveCurriculum();
  return curriculum.exercises.map((ex) => ({
    project: ex.project_id,
    exercise: ex.slug,
  }));
}

export async function generateMetadata({
  params,
}: StudioExercisePageProps): Promise<Metadata> {
  const { project, exercise } = await params;
  const bundle = await getLiveExerciseStudioBundle(project, exercise);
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
  const bundle = await getLiveExerciseStudioBundle(project, exercise);

  if (!bundle) {
    notFound();
  }

  return <StudioWorkbench bundle={bundle} />;
}
