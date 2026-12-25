"use client";

import { useState } from "react";
import Link from "next/link";

interface ConceptChipItem {
  id: string;
  title: string;
}

interface ConceptChipsProps {
  items: ConceptChipItem[];
  maxVisible?: number;
}

export function ConceptChips({ items, maxVisible = 3 }: ConceptChipsProps) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const visibleItems = expanded ? items : items.slice(0, maxVisible);
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {visibleItems.map((concept) => (
        <Link
          key={concept.id}
          href={`/docs/concepts/${concept.id}`}
          className="inline-flex max-w-full items-center whitespace-normal break-words rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 text-left font-mono text-[11px] leading-snug text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
        >
          <span>{concept.title}</span>
        </Link>
      ))}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={`Show ${hiddenCount} more concepts`}
          className="inline-flex shrink-0 items-center rounded-[4px] border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent transition-colors hover:bg-accent-subtle"
        >
          +{hiddenCount}
        </button>
      )}
      {expanded && items.length > maxVisible && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="inline-flex shrink-0 items-center rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-muted transition-colors hover:text-ink"
        >
          Show less
        </button>
      )}
    </div>
  );
}
