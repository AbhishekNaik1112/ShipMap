"use client";

import { useEffect } from "react";
import {
  BookOpen,
  ClipboardList,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  NotebookPen,
} from "lucide-react";
import type {
  CodeSelectionSnippet,
  ExerciseStudioBundle,
  PdfOpenTarget,
} from "@/lib/studio-types";
import { ConceptsTab } from "./ConceptsTab";
import { DiscussionTab } from "./DiscussionTab";
import { NotesTab } from "./NotesTab";
import { PlainEnglishTab } from "./PlainEnglishTab";
import { QuizTab } from "./QuizTab";
import { TaskTab } from "./TaskTab";

export type LeftPaneTab =
  | "plain_english"
  | "task"
  | "concepts"
  | "quiz"
  | "notes"
  | "discussion";

export interface LeftSpecPaneProps {
  bundle: ExerciseStudioBundle;
  activeTab: LeftPaneTab;
  onTabChange: (tab: LeftPaneTab) => void;
  pendingSnippet: CodeSelectionSnippet | null;
  onConsumePendingSnippet: () => void;
  onOpenPdf: (target: PdfOpenTarget) => void;
}

interface TabDef {
  id: LeftPaneTab;
  label: string;
  count?: number;
  icon: typeof ClipboardList;
}

export function LeftSpecPane({
  bundle,
  activeTab,
  onTabChange,
  pendingSnippet,
  onConsumePendingSnippet,
  onOpenPdf,
}: LeftSpecPaneProps) {
  useEffect(() => {
    if (pendingSnippet && activeTab !== "notes") {
      onTabChange("notes");
    }
  }, [pendingSnippet, activeTab, onTabChange]);

  const totalQuizCount = bundle.concepts.reduce(
    (sum, concept) => sum + concept.quiz.length,
    0
  );

  const tabs: TabDef[] = [
    { id: "plain_english", label: "Plain English", icon: Lightbulb },
    { id: "task", label: "Task", icon: ClipboardList },
    {
      id: "concepts",
      label: "Concepts & Sources",
      count: bundle.concepts.length,
      icon: BookOpen,
    },
    {
      id: "quiz",
      label: "Quiz",
      count: totalQuizCount,
      icon: HelpCircle,
    },
    { id: "notes", label: "Notes", icon: NotebookPen },
    { id: "discussion", label: "Discussion", icon: MessageSquare },
  ];

  return (
    <section
      aria-label="Exercise specification and learning resources"
      className="flex h-full min-h-0 flex-col bg-surface"
    >
      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Specification tabs"
        className="flex flex-wrap items-center gap-1 border-b border-hairline bg-canvas px-2.5 py-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`studio-left-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`studio-left-panel-${tab.id}`}
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex items-center gap-1.5 whitespace-normal rounded-[6px] border px-2 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? "border-accent bg-accent-subtle text-accent"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? (
                <span className="rounded-[4px] border border-hairline bg-canvas px-1 py-0 font-mono text-[10px] tabular-nums text-ink-muted">
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div
        id={`studio-left-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`studio-left-tab-${activeTab}`}
        className="min-h-0 flex-1 overflow-y-auto p-3.5"
      >
        {activeTab === "plain_english" ? (
          <PlainEnglishTab
            project={bundle.project}
            exercise={bundle.exercise}
            concepts={bundle.concepts}
            onSwitchToTask={() => onTabChange("task")}
          />
        ) : null}

        {activeTab === "task" ? <TaskTab exercise={bundle.exercise} /> : null}

        {activeTab === "concepts" ? (
          <ConceptsTab
            concepts={bundle.concepts}
            sourcesById={bundle.sourcesById}
            onOpenPdf={onOpenPdf}
          />
        ) : null}

        {activeTab === "quiz" ? <QuizTab concepts={bundle.concepts} /> : null}

        {activeTab === "notes" ? (
          <NotesTab
            bundle={bundle}
            pendingSnippet={pendingSnippet}
            onConsumePendingSnippet={onConsumePendingSnippet}
          />
        ) : null}

        {activeTab === "discussion" ? (
          <DiscussionTab
            exerciseSlug={`${bundle.project.id}/${bundle.exercise.slug}`}
          />
        ) : null}
      </div>
    </section>
  );
}
