import { ExplorerShell } from "@/components/ExplorerShell";
import { getLiveCurriculum } from "@/lib/curriculum-service";

export const revalidate = 60;

export default async function HomePage() {
  const curriculum = await getLiveCurriculum();
  return <ExplorerShell curriculum={curriculum} />;
}
