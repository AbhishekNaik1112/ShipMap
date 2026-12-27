export type LandmarkTag = "header" | "nav" | "main" | "aside" | "footer";

export interface LandmarkNode {
  tag: LandmarkTag;
  id?: string;
  ariaLabel?: string;
}

export interface HeadingNode {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export interface SkipLink {
  href: string;
  label: string;
}

export interface PageOutlineInput {
  skipLink: SkipLink | null;
  landmarks: LandmarkNode[];
  headings: HeadingNode[];
}

export type AuditIssueCode =
  | "MISSING_SKIP_LINK"
  | "BROKEN_SKIP_TARGET"
  | "MAIN_COUNT_INVALID"
  | "DUPLICATE_NAV_UNLABELED"
  | "MISSING_H1"
  | "MULTIPLE_H1"
  | "HEADING_LEVEL_SKIPPED";

export interface AuditIssue {
  code: AuditIssueCode;
  message: string;
}

export interface PageAuditResult {
  passed: boolean;
  issues: AuditIssue[];
}

export function auditPageOutline(input: PageOutlineInput): PageAuditResult {
  void input;
  throw new Error("Implement auditPageOutline");
}
