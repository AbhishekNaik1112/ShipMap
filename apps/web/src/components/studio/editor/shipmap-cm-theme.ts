import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

export type ThemeMode = "light" | "dark";

export function detectActiveTheme(): ThemeMode {
  if (typeof document === "undefined") {
    return "light";
  }
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") {
    return attr;
  }
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

export function observeDocumentTheme(
  onThemeChange: (mode: ThemeMode) => void
): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  let currentMode = detectActiveTheme();

  const notifyIfChanged = () => {
    const nextMode = detectActiveTheme();
    if (nextMode !== currentMode) {
      currentMode = nextMode;
      onThemeChange(nextMode);
    }
  };

  const observer = new MutationObserver(() => {
    notifyIfChanged();
  });

  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  const mediaQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  if (mediaQuery) {
    mediaQuery.addEventListener("change", notifyIfChanged);
  }

  return () => {
    observer.disconnect();
    if (mediaQuery) {
      mediaQuery.removeEventListener("change", notifyIfChanged);
    }
  };
}

const lightHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "var(--sm-color-text-muted)",
    fontStyle: "italic",
  },
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
      tags.modifier,
    ],
    color: "oklch(0.42 0.095 182)",
    fontWeight: "600",
  },
  {
    tag: [tags.string, tags.docString, tags.character, tags.inserted],
    color: "oklch(0.41 0.105 155)",
  },
  {
    tag: [
      tags.number,
      tags.integer,
      tags.float,
      tags.bool,
      tags.null,
      tags.atom,
      tags.unit,
      tags.constant(tags.name),
    ],
    color: "oklch(0.45 0.115 62)",
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.macroName],
    color: "oklch(0.45 0.11 68)",
    fontWeight: "500",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.definition(tags.function(tags.variableName)),
      tags.labelName,
    ],
    color: "oklch(0.43 0.11 232)",
  },
  {
    tag: [tags.propertyName, tags.attributeName, tags.attributeValue],
    color: "oklch(0.43 0.085 215)",
  },
  {
    tag: [tags.variableName, tags.definition(tags.variableName)],
    color: "var(--sm-color-text-primary)",
  },
  {
    tag: [
      tags.self,
      tags.special(tags.variableName),
      tags.special(tags.string),
      tags.regexp,
      tags.escape,
      tags.deleted,
    ],
    color: "oklch(0.48 0.15 24)",
  },
  {
    tag: [tags.operator, tags.punctuation, tags.bracket, tags.separator],
    color: "var(--sm-color-text-secondary)",
  },
  {
    tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3],
    color: "oklch(0.42 0.095 182)",
    fontWeight: "600",
  },
  {
    tag: [tags.strong],
    fontWeight: "600",
    color: "var(--sm-color-text-primary)",
  },
  {
    tag: [tags.emphasis],
    fontStyle: "italic",
    color: "var(--sm-color-text-secondary)",
  },
  {
    tag: [tags.link, tags.url],
    color: "oklch(0.43 0.11 232)",
    textDecoration: "underline",
  },
  {
    tag: [tags.invalid],
    color: "var(--sm-color-status-fail)",
    textDecoration: "underline wavy",
  },
]);

const darkHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "var(--sm-color-text-muted)",
    fontStyle: "italic",
  },
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
      tags.modifier,
    ],
    color: "oklch(0.76 0.115 180)",
    fontWeight: "600",
  },
  {
    tag: [tags.string, tags.docString, tags.character, tags.inserted],
    color: "oklch(0.76 0.115 155)",
  },
  {
    tag: [
      tags.number,
      tags.integer,
      tags.float,
      tags.bool,
      tags.null,
      tags.atom,
      tags.unit,
      tags.constant(tags.name),
    ],
    color: "oklch(0.81 0.115 74)",
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.macroName],
    color: "oklch(0.80 0.11 76)",
    fontWeight: "500",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.definition(tags.function(tags.variableName)),
      tags.labelName,
    ],
    color: "oklch(0.77 0.105 228)",
  },
  {
    tag: [tags.propertyName, tags.attributeName, tags.attributeValue],
    color: "oklch(0.78 0.085 205)",
  },
  {
    tag: [tags.variableName, tags.definition(tags.variableName)],
    color: "var(--sm-color-text-primary)",
  },
  {
    tag: [
      tags.self,
      tags.special(tags.variableName),
      tags.special(tags.string),
      tags.regexp,
      tags.escape,
      tags.deleted,
    ],
    color: "oklch(0.73 0.145 25)",
  },
  {
    tag: [tags.operator, tags.punctuation, tags.bracket, tags.separator],
    color: "var(--sm-color-text-secondary)",
  },
  {
    tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3],
    color: "oklch(0.76 0.115 180)",
    fontWeight: "600",
  },
  {
    tag: [tags.strong],
    fontWeight: "600",
    color: "var(--sm-color-text-primary)",
  },
  {
    tag: [tags.emphasis],
    fontStyle: "italic",
    color: "var(--sm-color-text-secondary)",
  },
  {
    tag: [tags.link, tags.url],
    color: "oklch(0.77 0.105 228)",
    textDecoration: "underline",
  },
  {
    tag: [tags.invalid],
    color: "var(--sm-color-status-fail)",
    textDecoration: "underline wavy",
  },
]);

function buildEditorChromeTheme(mode: ThemeMode): Extension {
  const isDark = mode === "dark";
  return EditorView.theme(
    {
      "&": {
        backgroundColor: "var(--sm-color-bg-surface)",
        color: "var(--sm-color-text-primary)",
        height: "100%",
        fontFamily:
          'var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      },
      "&.cm-focused": {
        outline: "none",
      },
      ".cm-scroller": {
        overflow: "auto",
        lineHeight: "1.6",
        fontFamily:
          'var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      },
      ".cm-content": {
        caretColor: "var(--sm-color-accent-primary)",
        padding: "0.75rem 0",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--sm-color-accent-primary)",
        borderLeftWidth: "2px",
      },
      ".cm-fat-cursor": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 75%, transparent) !important",
        color: "var(--sm-color-accent-ink) !important",
      },
      "&:not(.cm-focused) .cm-fat-cursor": {
        backgroundColor: "transparent !important",
        outline: "1px solid var(--sm-color-accent-primary)",
      },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
        {
          backgroundColor:
            "color-mix(in oklch, var(--sm-color-accent-primary) 20%, transparent)",
        },
      ".cm-selectionMatch": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 14%, transparent)",
        outline:
          "1px solid color-mix(in oklch, var(--sm-color-accent-primary) 35%, transparent)",
      },
      ".cm-gutters": {
        backgroundColor: "var(--sm-color-bg-canvas)",
        color: "var(--sm-color-text-muted)",
        borderRight: "1px solid var(--sm-color-border-hairline)",
        userSelect: "none",
      },
      ".cm-lineNumbers .cm-gutterElement": {
        padding: "0 0.65rem 0 0.55rem",
        minWidth: "2.5rem",
        fontVariantNumeric: "tabular-nums",
      },
      ".cm-activeLine": {
        backgroundColor: isDark
          ? "color-mix(in oklch, var(--sm-color-bg-subtle) 55%, transparent)"
          : "color-mix(in oklch, var(--sm-color-bg-subtle) 70%, transparent)",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "var(--sm-color-bg-subtle)",
        color: "var(--sm-color-text-primary)",
        fontWeight: "600",
      },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 16%, transparent)",
        outline: "1px solid var(--sm-color-accent-primary)",
        borderRadius: "2px",
      },
      ".cm-panels": {
        backgroundColor: "var(--sm-color-bg-canvas)",
        color: "var(--sm-color-text-primary)",
        borderBottom: "1px solid var(--sm-color-border-hairline)",
      },
      ".cm-panels.cm-panels-bottom": {
        borderTop: "1px solid var(--sm-color-border-hairline)",
        borderBottom: "none",
      },
      ".cm-search": {
        padding: "0.4rem 0.6rem",
        display: "flex",
        flexWrap: "wrap",
        gap: "0.375rem",
        alignItems: "center",
        fontSize: "12px",
      },
      ".cm-textfield": {
        backgroundColor: "var(--sm-color-bg-surface)",
        color: "var(--sm-color-text-primary)",
        border: "1px solid var(--sm-color-border-hairline)",
        borderRadius: "4px",
        padding: "0.2rem 0.45rem",
      },
      ".cm-button": {
        backgroundColor: "var(--sm-color-bg-surface)",
        color: "var(--sm-color-text-primary)",
        border: "1px solid var(--sm-color-border-hairline)",
        borderRadius: "4px",
        backgroundImage: "none",
        padding: "0.2rem 0.5rem",
        cursor: "pointer",
      },
      ".cm-button:hover": {
        borderColor: "var(--sm-color-border-strong)",
      },
      ".cm-searchMatch": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-status-warn) 24%, transparent)",
        outline: "1px solid var(--sm-color-status-warn)",
      },
      ".cm-searchMatch.cm-searchMatch-selected": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 28%, transparent)",
        outline: "1px solid var(--sm-color-accent-primary)",
      },
      ".cm-vim-panel": {
        padding: "0.25rem 0.65rem",
        fontSize: "12px",
        fontFamily:
          'var(--font-jetbrains-mono), "JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
        color: "var(--sm-color-text-primary)",
      },
      ".cm-vim-panel input": {
        color: "var(--sm-color-text-primary)",
        backgroundColor: "transparent",
      },
      ".cm-tooltip": {
        backgroundColor: "var(--sm-color-bg-surface)",
        color: "var(--sm-color-text-primary)",
        border: "1px solid var(--sm-color-border-strong)",
        borderRadius: "6px",
      },
      /* MergeView diff colors (zero purple/indigo) */
      ".cm-mergeView": {
        backgroundColor: "var(--sm-color-bg-surface)",
      },
      ".cm-mergeViewEditors": {
        display: "flex",
        alignItems: "stretch",
      },
      ".cm-mergeViewEditor": {
        minWidth: "0",
      },
      ".cm-changedLine": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 10%, transparent)",
      },
      ".cm-changedText": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-accent-primary) 24%, transparent)",
      },
      ".cm-deletedChunk": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-status-fail) 10%, transparent)",
      },
      ".cm-deletedChunk .cm-deletedText": {
        backgroundColor:
          "color-mix(in oklch, var(--sm-color-status-fail) 24%, transparent)",
      },
      ".cm-changedLineGutter": {
        backgroundColor: "var(--sm-color-accent-primary)",
      },
      ".cm-deletedLineGutter": {
        backgroundColor: "var(--sm-color-status-fail)",
      },
    },
    { dark: isDark }
  );
}

export function createShipMapCmTheme(mode: ThemeMode): Extension {
  return [
    buildEditorChromeTheme(mode),
    syntaxHighlighting(mode === "dark" ? darkHighlightStyle : lightHighlightStyle),
  ];
}

export function createFontSizeTheme(fontSize: number): Extension {
  const clamped = Math.min(20, Math.max(12, Math.round(fontSize)));
  return EditorView.theme({
    "&": {
      fontSize: `${clamped}px`,
    },
    ".cm-scroller": {
      fontSize: `${clamped}px`,
    },
  });
}
