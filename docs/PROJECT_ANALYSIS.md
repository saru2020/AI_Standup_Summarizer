# Project analysis

*Read time: 1 min*

Based on `main` at [677a38f](https://github.com/saru2020/AI_Standup_Summarizer/tree/677a38facfa5183af97f5e2b78c5e84a63bf4fc4) (2025-08-15).

AI Standup Summarizer is a localhost proof of concept in two parts: a standup form whose notes Google Gemini summarizes, and a lab that times the same service over HTTP and gRPC. It suits developers who want a small, runnable comparison of the two protocols. It was written in two commits on 2025-08-15.

A React and Vite page calls a GraphQL API that serverless-offline runs as a Lambda function. The API stores updates in MongoDB and calls the summarizer over HTTP (another serverless-offline service) or gRPC (a standalone Node server). Everything runs on one machine, with Docker for the databases; nothing is deployed.

At `677a38f` the backend builds and its one test passes, but there is no CI, the runtime is Node 18, past end of life since 2025-04-30, and production dependencies carry 13 advisories, 3 of them critical. The top three risks:

1. Summaries cannot work: the code asks for `gemini-1.5-flash`, shut down on 2025-09-29, through an SDK whose support ended on 2025-11-30.
2. The comparison is wrong: the HTTP ping route is missing, updates go over HTTP whichever protocol is picked, and heavy payload results carry no size.
3. Setup fails: until this change the README skipped the build and gave the wrong database ports, and the frontend's npm lockfile breaks installs on Apple Silicon and Linux.

To run it, follow the Quick start in the [README](../README.md). [Detailed analysis](PROJECT_ANALYSIS_DETAILED.md).
