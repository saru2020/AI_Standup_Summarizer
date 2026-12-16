# Improvement plan

*Read time: 1 min*

For `main` at [677a38f](https://github.com/saru2020/AI_Standup_Summarizer/tree/677a38facfa5183af97f5e2b78c5e84a63bf4fc4) (2025-08-15). Three items have pull requests and one is done alongside these documents; the rest are proposed. No issues had been filed by 2026-11-28.

- **IMP-01, P1:** Use the protocol picked for updates, route the HTTP ping and report heavy payload sizes, so the HTTP and gRPC results can be compared. Addressed in [#1](https://github.com/saru2020/AI_Standup_Summarizer/pull/1).
- **IMP-02, P1:** Summarize with a supported Gemini model, set in `GEMINI_MODEL`, and then the `@google/genai` SDK; `gemini-1.5-flash` was shut down on 2025-09-29. Proposed.
- **IMP-03, P1:** Run `npm audit fix` in the backend: it clears 58 of 70 advisories, all 13 in production dependencies included, without a major version. Proposed.
- **IMP-04, P1:** CI for the backend build and tests and the frontend type check. Addressed in [#3](https://github.com/saru2020/AI_Standup_Summarizer/pull/3).
- **IMP-07, P1:** Make the frontend install with npm on Apple Silicon and Linux, by regenerating its lockfile or keeping Yarn only. Proposed.

IMP-05 brings `.env.example` in line with the code and docker-compose ([#2](https://github.com/saru2020/AI_Standup_Summarizer/pull/2)), and IMP-06 corrects the README Quick start alongside these documents. Node 18 reached end of life on 2025-04-30; IMP-12 moves to Node 24.

[Detailed improvement plan](IMPROVEMENT_PLAN_DETAILED.md).
