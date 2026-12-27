# Accessible Form Validation & ARIA Error Binding

Implement `validateSignupForm` and `getFieldAriaProps` in `starter/form_validation.ts` using pure, Node 22 erasable TypeScript.

## Expected Behavior

- `validateSignupForm(values)` trims string inputs and validates:
  - `fullName`: at least 2 characters after trimming, else error `{ field: "fullName", message: "Enter your full name (at least 2 characters).", errorId: "fullName-error" }`.
  - `email`: matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, else error `{ field: "email", message: "Enter a valid email address.", errorId: "email-error" }`.
  - `role`: one of `"engineer"`, `"designer"`, or `"manager"`, else error `{ field: "role", message: "Select a valid team role.", errorId: "role-error" }`.
- When valid: `{ isValid: true, errors: [], firstInvalidFieldId: null, summaryBannerId: null, liveAnnouncement: "" }`.
- When invalid: `firstInvalidFieldId` is `errors[0].field`, `summaryBannerId` is `"signup-error-summary"`, and `liveAnnouncement` is `"1 error found. Fix <field> first."` (or `"<n> errors found. Fix <field> first."` for `n > 1`).
- `getFieldAriaProps(field, hintId, summary, hasSubmitted)`:
  - Returns `{ id: field, "aria-invalid": "false", "aria-describedby": hintId ?? "" }` when `hasSubmitted` is `false` or when `field` has no error in `summary.errors`.
  - When `hasSubmitted` is `true` and `field` has an error, returns `"aria-invalid": "true"` and `"aria-describedby"` containing `hintId` (if non-null) followed by `error.errorId`, space-separated.
