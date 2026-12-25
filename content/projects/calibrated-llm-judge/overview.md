# Calibrated LLM-as-a-Judge Panel & Leakage Audit

Build the statistical quality gates required before trusting an LLM judge or publishing a benchmark score: position/verbosity bias detection, Cohen's kappa calibration against human gold labels, and n-gram + canary contamination audits.

## What You Will Build

1. **Pairwise Bias Auditor (`01-pairwise-bias-audit`)**: Dual-order `(A, B)` / `(B, A)` consistency resolver that isolates position bias and measures length-win correlation for verbosity bias.
2. **Cohen's Kappa Calibrator (`02-cohens-kappa-calibrator`)**: Chance-adjusted inter-annotator agreement (`(P_o - P_e) / (1 - P_e)`), confusion matrix generation, and minimum-kappa deployment gates.
3. **Leakage & Canary Scanner (`03-leakage-canary-scanner`)**: Normalized token n-gram overlap detector (`n >= 8`) paired with benchmark canary-GUID scanning.

## Why It Matters

An uncalibrated LLM judge or contaminated eval set produces confidently wrong leaderboards. Applying dual-swap audits, chance-corrected agreement, and leakage scanning makes evaluation results defensible.
