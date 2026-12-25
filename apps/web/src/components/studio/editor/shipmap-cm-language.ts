import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { PostgreSQL, sql } from "@codemirror/lang-sql";
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { CodeSelectionSnippet, StudioLanguage } from "@/lib/studio-types";

export function getLanguageExtension(language: StudioLanguage): Extension {
  switch (language) {
    case "python":
      return python();
    case "typescript":
      return javascript({ typescript: true });
    case "sql":
      return sql({ dialect: PostgreSQL });
    case "json":
      return json();
    case "markdown":
      return markdown();
    case "text":
    default:
      return [];
  }
}

export function extractSelectionSnippet(
  view: EditorView,
  filePath: string,
  language: StudioLanguage
): CodeSelectionSnippet {
  const { doc, selection } = view.state;
  const main = selection.main;

  if (main.from === main.to) {
    const line = doc.lineAt(main.head);
    return {
      filePath,
      startLine: line.number,
      endLine: line.number,
      language,
      code: line.text,
    };
  }

  const startLineObj = doc.lineAt(main.from);
  const rawEndLineObj = doc.lineAt(main.to);
  const endLineNumber =
    main.to > main.from && main.to === rawEndLineObj.from
      ? Math.max(startLineObj.number, rawEndLineObj.number - 1)
      : rawEndLineObj.number;

  return {
    filePath,
    startLine: startLineObj.number,
    endLine: endLineNumber,
    language,
    code: doc.sliceString(main.from, main.to),
  };
}
