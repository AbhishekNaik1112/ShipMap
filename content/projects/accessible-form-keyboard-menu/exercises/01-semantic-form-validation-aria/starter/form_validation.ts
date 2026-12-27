export type SignupField = "fullName" | "email" | "role";

export interface FormValues {
  fullName: string;
  email: string;
  role: string;
}

export interface FieldError {
  field: SignupField;
  message: string;
  errorId: string;
}

export interface ValidationSummary {
  isValid: boolean;
  errors: FieldError[];
  firstInvalidFieldId: SignupField | null;
  summaryBannerId: string | null;
  liveAnnouncement: string;
}

export interface FieldAriaAttributes {
  id: SignupField;
  "aria-invalid": "true" | "false";
  "aria-describedby": string;
}

export function validateSignupForm(values: FormValues): ValidationSummary {
  void values;
  throw new Error("Implement validateSignupForm");
}

export function getFieldAriaProps(
  field: SignupField,
  hintId: string | null,
  summary: ValidationSummary,
  hasSubmitted: boolean
): FieldAriaAttributes {
  void field;
  void hintId;
  void summary;
  void hasSubmitted;
  throw new Error("Implement getFieldAriaProps");
}
