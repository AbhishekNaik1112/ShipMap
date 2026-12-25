import { ExplorerShell } from "@/components/ExplorerShell";
import { getCurriculum } from "@/lib/content";

export default function HomePage() {
  const curriculum = getCurriculum();
  return <ExplorerShell curriculum={curriculum} />;
}
