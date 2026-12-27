# Product brief: Launch Gate

## User
A product manager who has eval results for an AI feature and has to recommend whether to launch.

## Problem
The score comes from an imperfect AI judge, on a limited sample, averaged over different users. None of that shows up in a single percentage.

**Evidence.** In [ICONIQ's 2026 survey](https://iconiq.com/growth/reports/state-of-ai-2026) of about 300 executives building AI products, 67% said quality checks come from user feedback and 21% from proactive adversarial testing. [Lee et al.](https://arxiv.org/abs/2511.21140) show that a judge's raw pass rate is biased.

**Weak spot in the evidence.** No survey found names "setting a launch threshold" as a top PM problem. That is an inference to test with users.

## Goal
Someone with eval counts can reach a decision they can defend, and know what evidence is missing, within five minutes.

## In scope
Corrected quality by user group, a clear recommendation, a severe-failure stop, the next most useful evidence, CSV loading, and a note to share.

## Out of scope
Running the evals, storing results, and choosing the quality bar for the user.

## How success would be measured (nothing measured yet)
- **Main measure:** share of visitors with their own data who copy a decision note
- **Understanding:** in user tests, people can explain why the sample says "Ship to English only"
- **Guardrail:** nobody reads "Not clear yet" as a pass

## Riskiest assumption
That PMs have human labels to check the judge against. If most do not, the tool should start by helping them label 50 to 100 answers.
