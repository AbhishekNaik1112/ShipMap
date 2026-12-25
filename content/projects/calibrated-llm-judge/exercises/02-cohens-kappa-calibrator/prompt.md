# Cohen's Kappa Inter-Annotator Judge Calibration

Implement categorical Cohen's kappa and a calibration gate comparing LLM judge verdicts against held-out human expert labels.

## Expected Behavior

- `cohens_kappa(human_labels, judge_labels)` validates equal non-empty lengths, computes:
  - `P_o = matches / n`
  - `P_e = sum((count_h[c] / n) * (count_j[c] / n) for c in all_labels)`
  - If `P_e == 1.0`: return `1.0` when `P_o == 1.0` else `0.0`.
  - Otherwise `(P_o - P_e) / (1.0 - P_e)`.
- `calibrate_judge(human_labels, judge_labels, *, min_kappa=0.61)` returns `CalibrationResult(observed_agreement, expected_agreement, kappa, passed_gate, band_label)` using Landis & Koch agreement bands.
