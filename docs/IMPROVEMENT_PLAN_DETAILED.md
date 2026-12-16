# Improvement plan (detailed)

*Read time: 17 mins*

For `main` at [677a38f](https://github.com/saru2020/AI_Standup_Summarizer/tree/677a38facfa5183af97f5e2b78c5e84a63bf4fc4) (2025-08-15), written on 2026-11-28. Short version: [IMPROVEMENT_PLAN.md](IMPROVEMENT_PLAN.md). Evidence: [detailed analysis](PROJECT_ANALYSIS_DETAILED.md).

There is no P0 item: nothing is deployed, and the security items below only matter while the stack runs on a developer's machine, so they are rated P1 to P3. Three items have pull requests, and IMP-06 is done alongside these documents. The three pull requests and this change touch different files and merge in any order; once IMP-04 is on `main`, CI runs the tests that IMP-01 adds.

| ID | Priority | Item | Status |
|---|---|---|---|
| IMP-01 | P1 | Use the requested protocol, route the HTTP ping and report heavy payload sizes | Addressed in [#1](https://github.com/saru2020/AI_Standup_Summarizer/pull/1) |
| IMP-02 | P1 | Summarize with a supported Gemini model and SDK | Proposed |
| IMP-03 | P1 | Clear the advisories that `npm audit fix` can fix | Proposed |
| IMP-04 | P1 | Build, test and type-check in CI | Addressed in [#3](https://github.com/saru2020/AI_Standup_Summarizer/pull/3) |
| IMP-05 | P1 | Align `.env.example` with the code and docker-compose | Addressed in [#2](https://github.com/saru2020/AI_Standup_Summarizer/pull/2) |
| IMP-06 | P1 | Correct the README Quick start and link these documents | Addressed alongside these documents |
| IMP-07 | P1 | Make the frontend install with npm on every platform | Proposed |
| IMP-08 | P2 | Show failed lab calls as failures | Proposed |
| IMP-09 | P2 | Make heavy payloads match their labels, with an upper bound | Proposed |
| IMP-10 | P2 | Time the protocol call on the server | Proposed |
| IMP-11 | P2 | Keep the running stack to this machine | Proposed |
| IMP-12 | P2 | Move to Node 24 | Proposed |
| IMP-13 | P2 | Make `npm run dev` work as documented | Proposed |
| IMP-14 | P2 | Test the handlers, the gRPC server, the data generator and the lab hook | Proposed |
| IMP-15 | P3 | Replace express-graphql and settle the Serverless tool chain | Proposed |
| IMP-16 | P3 | Drop the unused MySQL and LocalStack services, or use MySQL | Proposed |
| IMP-17 | P3 | Remove dead code, add a linter and make the frontend strict | Proposed |
| IMP-18 | P3 | Bring the component README and the implementation plan up to date | Proposed |
| IMP-19 | P3 | Decide on a license | Proposed |

## Fixes

### IMP-01, P1: Use the requested protocol, route the HTTP ping and report heavy payload sizes

- Problem and evidence: three bugs break the comparison at `677a38f` (see [Code quality](PROJECT_ANALYSIS_DETAILED.md#code-quality)). `createUpdate` reads a top-level `protocol` argument that the schema does not have (`resolvers.ts:110`; the protocol is part of the input, `schema.ts:8`), so updates always go over HTTP: with `input.protocol: "grpc"` the call failed with the HTTP summarizer's "Request failed with status code 500". `serverless.summarizer.yml` routes only `/summarize` and `/heavy-payload`, so every HTTP light test got a 404. `testHeavyPayload` reads `total_size_bytes` and `data_chunks` (`resolvers.ts:162-163`), which neither server returns, so every result had a null size and a count of 0.
- Proposed change: `createUpdate` takes the protocol from `input.protocol` (`grpc` selects gRPC; anything else, including the page's "Both", uses HTTP). A `ping` function in `serverless.summarizer.yml` routes `POST /ping` to the existing handler. `testHeavyPayload` reports `actual_size_bytes` and the number of users, transactions and log records. Jest moves to ts-jest's ESM preset under `node --experimental-vm-modules`, because `resolvers.ts` uses `import.meta`, and `resolvers.test.ts` adds five tests against stand-in HTTP and gRPC servers on loopback, with MongoDB mocked.
- Benefit: the light test, the heavy tests and update routing work over both protocols.
- Effort: S. Risk: low; the one behavior change is that gRPC is used when asked for.
- Dependencies: none. Once IMP-04 is on `main`, CI runs the new tests.
- Acceptance criteria: the build and 6 tests pass on Node 18 and 22 with the network off, and 3 of the 5 new tests fail against `677a38f`. On a local serverless-offline run, `POST /ping` returns 200, the HTTP light test succeeds, the 100 KB and 1,024 KB tests report 28,745 bytes and 80 records and 295,395 bytes and 820 records over HTTP (gRPC alike), and `createUpdate` with `grpc` ends in the gRPC server's missing-key error.
- Status: Addressed in [#1](https://github.com/saru2020/AI_Standup_Summarizer/pull/1).

### IMP-02, P1: Summarize with a supported Gemini model and SDK

- Problem and evidence: both summarizers ask for `gemini-1.5-flash` (`summarizer.ts:14`, `grpc-server.ts:27`), which Google shut down on 2025-09-29 according to the Gemini API release notes, through `@google/generative-ai` 0.24.1, whose support ended on 2025-11-30. No update can get a summary, even with a valid key. Not verified with a key: no request was sent to Gemini. The prompt and the call are also duplicated in the two files.
- Proposed change: move `summarizeWithGemini` into one module that both servers use, and read the model from a new `GEMINI_MODEL` setting, added to `.env.example` and to the summarizer's `provider.environment`, with a current default. The release notes of 2026-09-18 recommend Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) or 3.8 Flash for new projects. Then replace the SDK with `@google/genai` (3.6.1), which needs Node 22 or later.
- Benefit: summaries work again, and the next model retirement is a settings change.
- Effort: S for the model setting, M with the SDK. Risk: medium; the new SDK has a different API, and only a real key can confirm a summary.
- Dependencies: the SDK step needs IMP-12.
- Acceptance criteria: a test with the Gemini request stubbed shows that both servers send the configured model; with a key, `createUpdate` returns a summary over HTTP and over gRPC.
- Status: Proposed. Verifying it needs a Gemini API key.

### IMP-08, P2: Show failed lab calls as failures

- Problem and evidence: `useStandupApi.ts` only checks for GraphQL `errors` (lines 64, 83, 126, 174, 195 and 240), never the `success` flag that `testPerformance` and `testHeavyPayload` return, so a failed call still records a duration, and with "Both" selected `PerformanceMetrics.tsx:152-158` names a winner. At `677a38f` every HTTP light test fails this way.
- Proposed change: treat `success: false` as an error in the hook: show the returned `error` and record no timing for that protocol. In "Both" mode, show the comparison only when both calls succeeded.
- Benefit: the lab can no longer present a failed call as a result.
- Effort: S. Risk: low.
- Dependencies: none; IMP-14 adds the test.
- Acceptance criteria: with the HTTP ping route missing, the page shows the 404 error and no HTTP timing; when both calls succeed, the comparison appears as before.
- Status: Proposed.

### IMP-09, P2: Make heavy payloads match their labels, with an upper bound

- Problem and evidence: requests for 100, 500 and 1,024 KB returned 28,810, 144,005 and 295,457 bytes over HTTP, about 28% of the label, because `data-generator.ts` sizes its lists as if a record took 10, 5 or 2 KB (lines 108, 137 and 156) while records average about 360 bytes. `size_kb` has no upper bound in `resolvers.ts:154` or in either server (`summarizer.ts:76`, `grpc-server.ts:99`). The gRPC `HeavyPayload` handler also sends `response_metadata`, which the proto does not define, so `test-performance.js` prints `N/A` for the gRPC protocol and advantage (lines 78 and 79).
- Proposed change: add records until the JSON reaches the requested size; reject a `size_kb` above a limit in the resolver and in both servers, for example 2,048 KB, which keeps gRPC responses under grpc-js's default 4 MB receive limit (or raise that limit on the client); and either add the metadata to the proto or stop reading it in `test-performance.js`.
- Benefit: "1MB" means about 1 MB, and a single request can no longer exhaust a server's memory.
- Effort: S. Risk: low; larger payloads make the tests slower.
- Dependencies: IMP-01, for the reported sizes.
- Acceptance criteria: the 100, 500 and 1,024 KB tests report sizes within 5% of the label over both protocols; a request for 1,000,000 KB gets a validation error instead of a payload.
- Status: Proposed.

## Enhancements

### IMP-10, P2: Time the protocol call on the server

- Problem and evidence: the page times the whole GraphQL request in the browser (`useStandupApi.ts`), so each figure includes the hop to the API and the API's own Lambda emulation, while the README and the lab describe "pure communication timing".
- Proposed change: measure the summarizer call inside the resolver with `process.hrtime.bigint()`, return it in a new `duration_ms` field on `PerformanceTestResult` and `HeavyPayloadTestResult`, and show it next to the browser's figure.
- Benefit: the comparison isolates the protocol call.
- Effort: S. Risk: low; it adds a schema field.
- Dependencies: IMP-01 and IMP-08.
- Acceptance criteria: every lab result shows a server-side duration, and a resolver test checks that the field is set for both protocols.
- Status: Proposed.

## Testing

### IMP-04, P1: Build, test and type-check in CI

- Problem and evidence: at `677a38f` there is no `.github/workflows/`, so nothing builds or tests a change.
- Proposed change: `.github/workflows/ci.yml` on pull requests and pushes to `main`, on `ubuntu-24.04`, with a read-only token, a 10-minute timeout and superseded runs cancelled. Backend: `npm ci`, `npm run build` and `npm test` on Node 18, the declared runtime, and 22. Frontend: `npm ci` and `npx tsc -b` on Node 22; `vite build` is left out until IMP-07, because `frontend/package-lock.json` has no Linux Rollup binary.
- Benefit: build and test failures show up on the pull request; nothing is deployed.
- Effort: S. Risk: low.
- Dependencies: none.
- Acceptance criteria: actionlint reports nothing. Every step passes in an Ubuntu 24.04 linux/amd64 container on Node 18.20.8 and 22.23.5, with the tests run offline, both on the branch alone and with IMP-01 and IMP-05 merged (6 tests). The workflow passes on its pull request.
- Status: Addressed in [#3](https://github.com/saru2020/AI_Standup_Summarizer/pull/3).

### IMP-14, P2: Test the handlers, the gRPC server, the data generator and the lab hook

- Problem and evidence: at `677a38f` the only test checks the schema's root types, although `implementation_plan.md` ticks resolver and summarizer tests (lines 39 and 40). IMP-01 adds resolver tests; the Express handlers, the gRPC server, `data-generator.ts` and `useStandupApi.ts` still have none.
- Proposed change: Jest tests for the summarizer's Express app through `serverless-http` events (missing text, missing key, ping, heavy payload), for the gRPC handlers on a loopback port, and for the generator's sizes; Vitest tests for the hook's success and failure paths with `fetch` stubbed.
- Benefit: regressions in the handlers and in the lab's error handling show up in CI.
- Effort: M. Risk: low.
- Dependencies: IMP-01 for the ESM Jest setup, IMP-04 to run them, IMP-08 and IMP-09 for the behavior they check.
- Acceptance criteria: the new tests run in CI and cover each handler's error paths.
- Status: Proposed.

## Security

### IMP-03, P1: Clear the advisories that `npm audit fix` can fix

- Problem and evidence: `npm audit` reports 70 backend advisories, 13 of them in production dependencies: 3 critical (mongoose 8.17.1, protobufjs 7.5.3 through `@grpc/proto-loader`, proxy-addr 2.0.7 through express), 7 high and 3 moderate. npm lists a fix without a major version for 58 of the 70, including all 13 production ones. See [Security](PROJECT_ANALYSIS_DETAILED.md#security).
- Proposed change: `npm audit fix` in `backend/`, without `--force`, so that every package stays within its declared range, and commit the lockfile. The frontend's 6 advisories, all in its build tools, are handled with IMP-07's fresh lockfile; any that remain need a newer Vite after IMP-12.
- Benefit: no known critical advisories in what the services run.
- Effort: S. Risk: low; minor and patch updates, checked by the build, the tests and the runtime checks of IMP-01.
- Dependencies: none; IMP-04's CI checks the result. IMP-07 decides whether `yarn.lock` stays.
- Acceptance criteria: `npm audit --omit=dev` reports 0, and `npm audit` lists only the 12 that need a Serverless Framework major (IMP-15); the build, the tests and the runtime checks pass.
- Status: Proposed.

### IMP-11, P2: Keep the running stack to this machine

- Problem and evidence: the API reflects any `Origin` in `Access-Control-Allow-Origin` (`cors: true` in each `serverless.*.yml`): a preflight and a POST from `https://example.org` were both allowed, so a page on any site can read stored summaries and create updates from the developer's browser, unless the browser stops public pages from reaching `localhost`. docker-compose publishes MySQL, MongoDB and LocalStack on all interfaces, and the gRPC server binds `0.0.0.0` without TLS (`grpc-server.ts:132`).
- Proposed change: allow only the frontend's origin, `http://localhost:5173`, in the three Serverless files; publish the compose ports on `127.0.0.1` only (for example `"127.0.0.1:27018:27017"`); bind the gRPC server to `localhost` by default, with a `GRPC_HOST` setting for anyone who needs more.
- Benefit: while the stack runs, only this machine and the app's own page can reach it.
- Effort: S. Risk: low; using the stack from another device would need `GRPC_HOST` and a compose override.
- Dependencies: none; IMP-16 removes LocalStack and its Docker socket mount.
- Acceptance criteria: a preflight from another origin gets no `Access-Control-Allow-Origin`; `lsof` shows MongoDB and the gRPC server on loopback only; the page still works from `http://localhost:5173`.
- Status: Proposed.

## Developer experience

### IMP-05, P1: Align `.env.example` with the code and docker-compose

- Problem and evidence: `backend/.env.example` names `OPENAI_API_KEY`, which nothing reads (the code reads `GEMINI_API_KEY`), points `MONGO_URI` at port 27017 while docker-compose publishes 27018, and has no `GRPC_PORT`. Copied to `.env` as the README says, it made the API's `summaries` query end in "[504] - Lambda timeout" after 6 seconds against MongoDB on 27018.
- Proposed change: `GEMINI_API_KEY` instead of `OPENAI_API_KEY`, `MONGO_URI` on 27018 and `GRPC_PORT=50051`, with placeholders only.
- Benefit: the README's `cp .env.example .env` works with docker-compose.
- Effort: S. Risk: none at runtime, as serverless-dotenv-plugin never reads `.env.example`. A `backend/.env` made from the old example needs the same edits.
- Dependencies: none.
- Acceptance criteria: with the new example as `.env`, the `summaries` query returns an empty list against MongoDB on 27018 (it took 346 ms).
- Status: Addressed in [#2](https://github.com/saru2020/AI_Standup_Summarizer/pull/2).

### IMP-07, P1: Make the frontend install with npm on every platform

- Problem and evidence: `frontend/package-lock.json` lists only the Intel Mac builds of Rollup and esbuild, so after `npm install` or `npm ci` on Apple Silicon or Linux, `npm run dev` and `npm run build` fail with `Cannot find module @rollup/rollup-...`. `frontend/yarn.lock` is complete and works. Both packages keep two lockfiles that disagree, and npm rewrites `yarn.lock` on every install.
- Proposed change: keep one package manager per package. For npm, regenerate `frontend/package-lock.json` from a clean install so that it lists every platform's optional packages, delete both `yarn.lock` files, add `vite build` to CI and drop the README's Yarn note. For Yarn, delete the two `package-lock.json` files and use Yarn in the README and CI.
- Benefit: the README's commands work on any machine, and installs stop rewriting tracked files.
- Effort: S. Risk: low; a regenerated lockfile can move packages within their ranges, which CI checks.
- Dependencies: IMP-04, to add `vite build` to CI.
- Acceptance criteria: on Apple Silicon and in an Ubuntu 24.04 container, a clean install from the lockfile followed by `vite build` succeeds, and `git status` is clean afterwards.
- Status: Proposed.

### IMP-13, P2: Make `npm run dev` work as documented

- Problem and evidence: `start-dev.js` runs everything from `dist/`, but nothing builds it first. It reads `backend/.env` yet passes each service only its own port (lines 37 to 39 and 91 to 95), and `serverless.api.yml` resolves `${env:SUMMARIZER_PORT}` before serverless-dotenv-plugin loads `.env`, so a changed `SUMMARIZER_PORT` left the API calling 3002 (`connect ECONNREFUSED ::1:3002`). The Lambda ports 9001 to 9003 are fixed in the Serverless files, and `test-grpc.js:34` points to `npm run dev:grpc`, which does not exist.
- Proposed change: a `predev` script that runs the build; pass every parsed `.env` value to each child in `start-dev.js`; read the Lambda ports from settings with the current values as defaults; point `test-grpc.js` to `npm run dev`.
- Benefit: the documented command works on a fresh checkout and with other ports.
- Effort: S. Risk: low.
- Dependencies: IMP-05 for the settings in `.env.example`.
- Acceptance criteria: on a fresh checkout `npm run dev` starts all four services; with `SUMMARIZER_PORT` and the Lambda ports changed in `.env`, the light test still succeeds.
- Status: Proposed.

### IMP-17, P3: Remove dead code, add a linter and make the frontend strict

- Problem and evidence: `randomUUID` (`resolvers.ts:4`) and `getMySql` are unused, as are the `concurrently` and `ts-node` dev dependencies and the frontend's `graphql` dependency. `tsc --noUnusedLocals` finds 3 unused locals in the backend and 4 in the frontend, the gRPC code is typed `any`, the frontend `tsconfig.json` does not enable `strict`, and the gRPC server calls the deprecated `server.start()` (line 138). At `677a38f` there is no linter or formatter.
- Proposed change: remove the unused code and packages and the `server.start()` call, enable `strict` and `noUnusedLocals` in both `tsconfig.json` files, and add ESLint with the TypeScript and React Hooks rules to CI.
- Benefit: less code to read, and mistakes caught before review.
- Effort: S to M. Risk: low; `strict` may surface frontend type errors to fix.
- Dependencies: IMP-04; IMP-16 for `getMySql`.
- Acceptance criteria: both packages type-check with `strict` and `noUnusedLocals`, and ESLint passes in CI.
- Status: Proposed.

## Upgrades

### IMP-12, P2: Move to Node 24

- Problem and evidence: the project declares Node 18 (`runtime: nodejs18.x` at line 7 of each `serverless.*.yml`, README "Node.js 18+"), which reached end of life on 2025-04-30; AWS ended support for `nodejs18.x` on 2025-09-01. The newest Vite (8.4.0), serverless-offline (14.8.5), mongoose (9.13.1), graphql (17.1.0) and `@google/genai` (3.6.1) need Node 20.19 or 22.
- Proposed change: `runtime: nodejs24.x` in the three Serverless files, Node 24 in the README, Node 22 and 24 in the CI matrix, and `@types/node` 24. npm 11.19.0, which came with Node 24.20.0 here, holds back the install scripts of four packages (aws-sdk, es5-ext, protobufjs and serverless) until they are approved with `npm install-scripts approve`; the backend built and passed its test without them.
- Benefit: a supported runtime (Node 24 until 2028-04-30, and AWS supports `nodejs24.x` until the same date) and access to current releases.
- Effort: S. Risk: low; the backend at `677a38f` already builds and passes its test on Node 24.20.0.
- Dependencies: none. IMP-02's SDK step and IMP-15 follow it.
- Acceptance criteria: CI passes on Node 22 and 24, and the runtime checks of IMP-01 pass on Node 24.
- Status: Proposed.

### IMP-15, P3: Replace express-graphql and settle the Serverless tool chain

- Problem and evidence: npm marks `express-graphql` 0.12.0 as no longer maintained and points to `graphql-http` (1.23.1). The 12 backend advisories that `npm audit fix` cannot clear are in the Serverless Framework 3 tool chain (`serverless` 3.40.0, `serverless-offline` 13.9.0, `serverless-dotenv-plugin` and packages they pull in) and need a major version, such as Serverless Framework 4.47.0 or serverless-offline 14.
- Proposed change: serve GraphQL with `graphql-http` (GraphiQL as a separate dev page if wanted). For the tool chain, either move to Serverless Framework 4 and serverless-offline 14, or, since nothing is deployed, run the API and the summarizer as plain Node servers and drop the three Serverless files.
- Benefit: maintained packages and no remaining audit findings.
- Effort: M. Risk: medium; it changes how every service starts, and the HTTP timings would no longer include Lambda emulation.
- Dependencies: IMP-12; IMP-14 to cover the change.
- Acceptance criteria: `npm audit` reports 0 in the backend; the lab and updates work over both protocols.
- Status: Proposed.

## Infrastructure

### IMP-16, P3: Drop the unused MySQL and LocalStack services, or use MySQL

- Problem and evidence: docker-compose starts MySQL and LocalStack, but only `src/lib/mysql.ts` uses MySQL and nothing imports it, and nothing calls LocalStack, as the comment in `docker-compose.yml` says. LocalStack mounts the Docker socket (`docker-compose.yml:34`).
- Proposed change: remove both services and their volumes, `mysql.ts`, `mysql2` and the `MYSQL_*` settings; or, if the users and teams in `implementation_plan.md` are still wanted, call `getMySql` from a resolver and keep MySQL only.
- Benefit: a lighter first run, fewer open ports and no Docker socket inside a container.
- Effort: S. Risk: low.
- Dependencies: IMP-11 for the ports that remain.
- Acceptance criteria: `docker compose up -d` starts MongoDB only, and the lab and updates still work.
- Status: Proposed.

## Documentation

### IMP-06, P1: Correct the README Quick start and link these documents

- Problem and evidence: the Quick start skipped `npm run build`, gave MySQL and MongoDB as 3306 and 27017 although docker-compose publishes 3307 and 27018, asked for a global Serverless install that the scripts do not use, and its frontend `npm install` cannot start or build the app except on an Intel Mac. See [Getting started](PROJECT_ANALYSIS_DETAILED.md#getting-started-as-verified).
- Proposed change: a Documentation section that links these documents; `npm run build` before `npm run dev`; the published ports; no global Serverless install; a note to use `yarn install --frozen-lockfile` and `yarn dev` on Apple Silicon and Linux until IMP-07.
- Effort: S. Risk: none.
- Status: Addressed alongside these documents.

### IMP-18, P3: Bring the component README and the implementation plan up to date

- Problem and evidence: `frontend/src/components/README.md` leaves out `PerformanceTester`, `PerformanceMetrics` and `ProtocolSelector`, and its component tree has no lab. `implementation_plan.md` ticks tests (lines 39 and 40), "Ping Endpoints" (line 62) and protocol-based routing (line 23), none of which exist or work at `677a38f`. The README presents 100 KB to 1 MB payloads that are about 28% of those sizes.
- Proposed change: add the three components, their props and the current tree to the component README; update the plan's ticks as IMP-01 and IMP-14 land; give real payload sizes in the README once IMP-09 is done.
- Benefit: the documentation matches the code.
- Effort: S. Risk: none.
- Dependencies: IMP-01, IMP-09 and IMP-14.
- Acceptance criteria: every component in `frontend/src/components/` appears in its README, and every ticked item in `implementation_plan.md` exists on `main`.
- Status: Proposed.

### IMP-19, P3: Decide on a license

- Problem and evidence: at `677a38f` the public repository has no license file, and GitHub reports none, so others may read the code but have no right to reuse it.
- Proposed change: add a `LICENSE` file if reuse is intended.
- Effort: S. Risk: none.
- Dependencies: none.
- Acceptance criteria: GitHub shows the license on the repository page.
- Status: Proposed.

## Open issues

No issues had been filed by 2026-11-28, open or closed, so no item is triaged against an issue. The pull requests for this plan come from `fix/protocol-routing` (IMP-01), `ci/add-checks` (IMP-04), `chore/env-example` (IMP-05) and `docs/project-analysis` (these documents and IMP-06).

## Suggested order

1. Quick wins, with pull requests or done here: IMP-01, IMP-04, IMP-05 and IMP-06, in any order.
2. Next: IMP-03 and IMP-07, which CI then checks; IMP-02's model setting, which needs a Gemini key to verify; then IMP-08, IMP-09 and IMP-11.
3. Later: IMP-12, followed by IMP-02's SDK step and IMP-15; then IMP-10, IMP-13, IMP-14, IMP-16, IMP-17, IMP-18 and IMP-19.
