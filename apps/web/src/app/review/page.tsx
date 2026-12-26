import type { Metadata } from "next";
import {
  DailyReviewWorkbench,
  type ReviewConceptOption,
  type ReviewQuizCardItem,
} from "@/components/review/DailyReviewWorkbench";
import { getCurriculum } from "@/lib/content";
import type { SourceEntry } from "@/lib/types";

export const metadata: Metadata = {
  title: "Daily Review (FSRS)",
  description:
    "Spaced-repetition diagnostic review across all 72 ShipMap concept cards with offline IndexedDB persistence and optional cloud sync.",
};

export default function ReviewPage() {
  const curriculum = getCurriculum();

  const sourcesById: Record<string, SourceEntry> = {};
  for (const source of curriculum.sources) {
    sourcesById[source.id] = source;
  }

  const concepts: ReviewConceptOption[] = [];
  const cards: ReviewQuizCardItem[] = [];

  for (const concept of curriculum.concepts) {
    concepts.push({
      id: concept.id,
      title: concept.title,
    });
    concept.quiz.forEach((quizItem, idx) => {
      cards.push({
        quizItemId: `${concept.id}:${quizItem.id}`,
        conceptId: concept.id,
        conceptTitle: concept.title,
        conceptTags: concept.tags,
        conceptSources: concept.sources,
        quizId: quizItem.id,
        quizOrder: idx + 1,
        question: quizItem.question,
        expectedAnswer: quizItem.expected_answer,
        explanation: quizItem.explanation,
        commonMisconception: quizItem.common_misconception,
      });
    });
  }

  return (
    <DailyReviewWorkbench
      cards={cards}
      concepts={concepts}
      sourcesById={sourcesById}
    />
  );
}
