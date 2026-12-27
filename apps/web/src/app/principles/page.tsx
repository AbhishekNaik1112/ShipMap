import type { Metadata } from "next";
import { PrinciplesWorkbench } from "@/components/PrinciplesWorkbench";
import { getLiveCurriculum } from "@/lib/curriculum-service";
import { getLivePrinciples } from "@/lib/principles-service";
import { canonicalUrl, serializeJsonLd } from "@/lib/site";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Engineering Principles — SOLID, DRY, KISS, YAGNI & Systems Heuristics",
  description:
    "Reference guide to the 20 essential software design and distributed systems principles (SOLID, DRY, KISS, YAGNI, Law of Demeter, Idempotency, CAP, Defense in Depth) with code comparisons and human sources.",
  alternates: {
    canonical: canonicalUrl("/principles"),
  },
};

export default async function PrinciplesPage() {
  const [principles, curriculum] = await Promise.all([
    getLivePrinciples(),
    getLiveCurriculum(),
  ]);

  const trackTitlesById: Record<string, string> = {};
  for (const track of curriculum.tracks) {
    trackTitlesById[track.id] = `${track.number} ${track.title}`;
  }

  const principlesJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "ShipMap Engineering Principles",
    description:
      "Core software engineering and architecture principles grounded in vetted books, papers, and RFCs.",
    url: canonicalUrl("/principles"),
    numberOfItems: principles.length,
    license: "https://creativecommons.org/licenses/by/4.0/",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(principlesJsonLd) }}
      />
      <PrinciplesWorkbench
        principles={principles}
        trackTitlesById={trackTitlesById}
      />
    </>
  );
}
