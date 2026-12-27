# Launch Gate

**Is this AI feature good enough to ship?** Launch Gate turns eval results into a ship, hold or collect-more decision, corrected for the mistakes an AI judge makes.

Live: https://launch-gate-rosy.vercel.app

![Launch Gate recommending a launch to English users only](docs/screenshot.jpg)

## The problem

Teams often use one AI model to score another's answers, then compare the average score with a target. That goes wrong in two ways:

1. **The judge makes mistakes.** If it passes bad answers, the score is not the true quality.
2. **Averages hide groups.** In the sample data the judge reports 87% overall, above an 85% bar. After correction, Hinglish answers are likely only 54% to 78% good.

## What it does

- Corrects the judge's score using a batch of answers that people labelled
- Shows a likely range, not one number, for each user group
- Recommends shipping to everyone, shipping to some groups, collecting more evidence, or holding
- Opens or closes a barrier for each group as you drag your quality bar
- Says how many answers must pass for a group to clear the bar
- Shows what more test answers or human labels would buy you
- Loads a CSV (template included), remembers your numbers on your device, and copies a decision note or a shareable link

## Try it

Open the live link. Sample data is already loaded. Then set "Severe failures found" to 1, or drag the bar to 50%, and watch the decision change.

## Method

The correction and 95% range follow [Lee et al., arXiv 2511.21140](https://arxiv.org/abs/2511.21140). The ship, hold or collect rule is this project's own design choice. The tests include a simulation confirming that the range contains the true value about 95% of the time in two scenarios.

## Status

| | |
|---|---|
| Working | Everything described above |
| Simulated | The sample data is invented |
| Not done | No user testing yet. No separate judge check for each group |

## Documents

- [Product brief](docs/product-brief.md)
- [Decision log](docs/decision-log.md)

## Run it

It is a static page with no dependencies. `npm test` runs the tests (Node 20 or later). To open it locally, run `python -m http.server` and go to http://localhost:8000.

## How it was built

Kumar Shubham built this with Claude Code, which helped with research, code, tests and first drafts of these documents.
