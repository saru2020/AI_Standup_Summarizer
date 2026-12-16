# Project analysis (detailed)

*Read time: 16 mins*

Based on `main` at [677a38f](https://github.com/saru2020/AI_Standup_Summarizer/tree/677a38facfa5183af97f5e2b78c5e84a63bf4fc4) (2025-08-15), analyzed on 2026-11-28. Short version: [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md).

Line numbers refer to `677a38f`. Behavior described as observed was measured on macOS (Apple Silicon) with Node 18.20.8, the declared runtime, with network access denied except loopback, a throwaway `mongo:7` container and no Gemini API key, so no request reached Gemini.

## Purpose and current status

The repository holds two things that share one backend:

- A standup summarizer: a user submits a standup note, the GraphQL API asks a summarizer service for a Google Gemini summary, and the note and summary are stored in MongoDB.
- An HTTP versus gRPC lab: the same summarizer answers over HTTP (an Express app that serverless-offline runs as a Lambda function) and over gRPC (a standalone Node server), and the page times a light ping and three "heavy" payloads of synthetic records over either protocol or both.

It is a local proof of concept for developers trying out these technologies: the README, `implementation_plan.md` and the Serverless files all target `localhost`, and nothing in the repository deploys anything. At `677a38f` the public repository has two commits, both from 2025-08-15 (`a8eda25` the app, `677a38f` the HTTP and gRPC comparison), and no license or CI. No issues had been filed by 2026-11-28. The pull requests come from the branches named in the [improvement plan](IMPROVEMENT_PLAN_DETAILED.md), `fix/protocol-routing`, `ci/add-checks` and `chore/env-example`, and from `docs/project-analysis`, which adds these documents.

At `677a38f` it does not work end to end. Summaries depend on a Gemini model that has been shut down, and three bugs break the comparison: the HTTP light test always fails, updates never use gRPC, and heavy payload results carry no size (see [Risks and known issues](#risks-and-known-issues)).

## Tech stack

| Component | In use (lockfile or config) | Latest on 2026-11-28 | Notes |
|-|-|-|-|
| Node.js | 18: README "Node.js 18+", `runtime: nodejs18.x` at line 7 of each `serverless.*.yml` | 26.13.1, 24.22.3 and 22.23.5 (LTS lines) | Node 18 reached end of life on 2025-04-30, and AWS ended support for the `nodejs18.x` Lambda runtime on 2025-09-01 |
| Serverless Framework | 3.40.0 (dev dependency) | 4.47.0 | Only used to run `serverless offline` |
| serverless-offline | 13.9.0 | 14.8.5 | 14.8.5 needs Node 20.19 or later |
| serverless-dotenv-plugin | 6.0.0 | 6.0.0 | Copies every key in `backend/.env` over `provider.environment` |
| serverless-http | 3.2.0 | 4.0.0 | |
| express / express-graphql | 4.21.2 / 0.12.0 | 5.3.0 / 0.12.0 | npm marks express-graphql as no longer maintained and points to graphql-http (1.23.1) |
| graphql | 15.10.1 (backend), 16.11.0 (frontend) | 17.1.0 | 17 needs Node 22 or later; the frontend never imports the package |
| mongoose | 8.17.1 | 9.13.1 (8.24.11 on 8.x) | 9 needs Node 20.19 or later |
| mysql2 | 3.14.3 | 3.24.6 | Only used by a helper that nothing calls |
| @grpc/grpc-js / @grpc/proto-loader | 1.13.4 / 0.7.15 | 1.14.7 / 0.8.1 | |
| @google/generative-ai | 0.24.1 | 0.24.1, the last release | Legacy SDK: support ended on 2025-11-30 and its repository was archived on 2025-12-16. The successor, `@google/genai` 3.6.1, needs Node 22 or later |
| Gemini model | `gemini-1.5-flash` | | Shut down on 2025-09-29 (Gemini API release notes) |
| axios | 1.11.0 | 1.21.1 | |
| TypeScript | 5.9.2 | 7.0.2 | |
| Jest / ts-jest | 29.7.0 / 29.4.1 | 30.5.2 / 29.4.15 | |
| React / react-dom | 18.3.1 | 19.3.1 | |
| Vite | 5.4.19 | 8.4.0 | 8 needs Node 20.19, or 22.12 or later. No `@vitejs/plugin-react`; esbuild compiles the JSX |
| MongoDB image | `mongo:7` (7.0.48) | 9.0.8 | 7.0 reaches end of life on 2027-08-31 |
| MySQL image | `mysql:8`, the same image as `mysql:8.4` (8.4.13) | 9.7.4 (LTS) | 8.4 reaches end of life on 2032-04-30 |
| LocalStack image | `localstack/localstack:latest`, S3 only | | Not used by the code |

Installed versions come from the lockfiles; latest versions from the npm registry, endoflife.date and Docker Hub. Because the newest Vite, serverless-offline, graphql, mongoose and `@google/genai` releases need Node 20.19 or 22, upgrading them starts with Node (IMP-12 in the plan). The backend already builds and passes its test on Node 22.23.5 and 24.20.0.

## Architecture

### Components

```mermaid
flowchart LR
  UI["frontend: React + Vite, port 5173"] -->|"GraphQL POST /graphql"| API["API: Express + express-graphql under serverless-offline, port 3001"]
  API -->|"mongoose"| DB[("MongoDB, host port 27018")]
  API -->|"HTTP POST /summarize, /ping, /heavy-payload"| SUM["summarizer: Express under serverless-offline, port 3002"]
  API -->|"gRPC Summarize, Ping, HeavyPayload"| GRPC["gRPC server: Node, port 50051"]
  SUM -->|"generateContent"| GEM["Google Gemini API"]
  GRPC -->|"generateContent"| GEM
  NTF["notifier stub: serverless-offline, port 3003"]
```

The Express app has a `/ping` route, but `serverless.summarizer.yml` does not route it, so at `677a38f` it answers 404. Nothing calls the notifier. docker-compose also starts MySQL (host port 3307) and LocalStack (4566), which the code does not use.

### Directory map

| Path | Role |
|-|-|
| `backend/src/handlers/api.ts` | GraphQL endpoint (`express-graphql`, GraphiQL on) wrapped by `serverless-http` |
| `backend/src/handlers/summarizer.ts` | Express app: `POST /summarize` (Gemini), `POST /ping`, `POST /heavy-payload` |
| `backend/src/handlers/notifier.ts` | `POST /notify` stub that returns a fixed message |
| `backend/src/grpc-server.ts` | Standalone gRPC server with the same three operations |
| `backend/src/lib/resolvers.ts` | GraphQL resolvers, with an axios client and a gRPC client for the summarizer |
| `backend/src/lib/schema.ts` | GraphQL schema in SDL through `buildSchema` |
| `backend/src/lib/mongo.ts`, `mysql.ts` | MongoDB connection and `Update` model; a MySQL helper that nothing imports |
| `backend/src/lib/data-generator.ts` | Synthetic users, transactions and log entries for the heavy payload tests |
| `backend/proto/summarizer.proto` | gRPC service and messages, loaded at runtime by the server and the client |
| `backend/serverless.{api,summarizer,notifier}.yml` | Three Serverless services, only ever run with `serverless offline` |
| `backend/start-dev.js` | `npm run dev`: starts the three services and the gRPC server |
| `backend/test-performance.js`, `test-grpc.js` | Manual scripts against running services |
| `backend/src/__tests__/schema.test.ts` | The only test at `677a38f` |
| `frontend/src/hooks/useStandupApi.ts` | Every GraphQL call, the page state and the timings; the API URL is fixed at line 4 |
| `frontend/src/components/` | The lab (`PerformanceTester`, `ProtocolSelector`, `PerformanceMetrics`), the standup form and the summaries list |
| `docker-compose.yml` | MySQL (host port 3307), MongoDB (27018) and LocalStack (4566) |

### Entry points

- `backend/start-dev.js` (`npm run dev`) reads `backend/.env`, starts the three services with `npx serverless offline --config <file>` (line 37) and the gRPC server with `node dist/grpc-server.js` (line 94).
- The Serverless files name three handlers: `dist/handlers/api.graphql`, `dist/handlers/summarizer.http` (for both summarizer routes) and `dist/handlers/notifier.http`.
- `frontend/index.html` loads `src/main.tsx`, which renders `App.tsx`.
- Manual scripts: `npm run performance` (`test-performance.js`, which calls the summarizer directly on ports 3002 and 50051) and `node test-grpc.js`.

### Data flow

1. The page posts GraphQL requests to `http://localhost:3001/graphql`. `createUpdate` sends `input { userId, text, protocol }`, with the protocol picked in the lab.
2. The resolver asks the summarizer for a summary over HTTP (`SUMMARIZER_BASE_URL`, which `serverless.api.yml:16` sets to `http://localhost:${env:SUMMARIZER_PORT, '3002'}`) or over gRPC (`localhost:${GRPC_PORT}`), then stores `{ userId, text, summary, createdAt }` in the `updates` collection. At `677a38f` it always uses HTTP (see [Code quality](#code-quality)).
3. The summarizer and the gRPC server each send the note to Gemini with the same fixed prompt and return the text.
4. `testPerformance` and `testHeavyPayload` call the summarizer's ping or heavy payload operation over the chosen protocol and return a success flag and a few fields. The browser times the whole GraphQL request.

### External services

The Google Gemini API, through `@google/generative-ai` with the key in `GEMINI_API_KEY`, is the only external service. AWS is named as the Serverless provider, but only serverless-offline ever reads the Serverless files.

### Data model and storage

MongoDB holds the `Update` model (`mongo.ts`): `userId`, `text` and `summary` (all required) and `createdAt` (defaults to now). `summaries` returns at most 100, newest first (`resolvers.ts:100`). The database is `standups` when `backend/.env` is made from the example, and `ai-standup`, the default in `serverless.api.yml:11`, when there is no `.env`. `getMySql()` (`mysql.ts:4`) would create a `users` table, but nothing imports it.

### APIs

- GraphQL (`backend/src/lib/schema.ts`): queries `summaries(userId)`, `testPerformance(text, protocol)` and `testHeavyPayload(size_kb, protocol)`, and the mutation `createUpdate(input: CreateUpdateInput!)` (line 44), whose input holds the protocol (line 8). GraphiQL is served on the same path (`api.ts:15`).
- HTTP summarizer: `POST /summarize { text }` and `POST /heavy-payload { message, size_kb }`, plus an Express `POST /ping` (`summarizer.ts:56`) that `serverless.summarizer.yml` does not route.
- gRPC `summarizer.SummarizerService`: `Summarize`, `Ping` and `HeavyPayload` (`backend/proto/summarizer.proto`).
- Notifier: `POST /notify { userId }` returns a fixed message.

## Getting started, as verified

Prerequisites: Node 18 as declared, Docker, and a Gemini API key for real summaries. Settings read by the code: `GEMINI_API_KEY`, `MONGO_URI` and `GRPC_PORT`; the ports `API_PORT`, `SUMMARIZER_PORT` and `NOTIFIER_PORT`, read by `start-dev.js` and the Serverless files; `SUMMARIZER_BASE_URL`, set by `serverless.api.yml`; and `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD` and `MYSQL_DB`, read only by the unused MySQL helper.

Verified on `677a38f` with Node 18.20.8 and npm 10.8.2:

| Step | Result |
|-|-|
| `cd backend && npm ci` (or `npm install`) | OK, 1,105 packages. Both leave `package-lock.json` alone but rewrite the tracked `backend/yarn.lock` |
| `npm run build` | OK; `tsc` writes `dist/`, which every service runs from |
| `npm test` | OK: 1 suite, 1 test |
| `npm run test:coverage` | OK; it covers only `schema.ts`, the one file the test imports |
| `npx serverless --version` | `Framework Core: 3.40.0 (local)`: the scripts use the project's own copy, so no global install is needed |
| `node dist/grpc-server.js`, and `npx serverless offline --config serverless.summarizer.yml` or `serverless.api.yml` with `--httpPort` and `--lambdaPort` set to free ports | All three start; their behavior is under [Code quality](#code-quality) |
| `cd frontend && npm ci && npx tsc -b` | OK |
| `npm ci` or `npm install`, then `npm run dev` or `npm run build` (frontend) | Fails on Apple Silicon with `Cannot find module @rollup/rollup-darwin-arm64`, and on Linux x64 with the `rollup-linux-x64-gnu` equivalent |
| `yarn install --frozen-lockfile`, then `yarn build` or `yarn dev` (frontend) | OK: `frontend/yarn.lock` has every platform build. The build is a 162.89 kB bundle, and the dev server serves the page |

Not verified: `npm run dev` as written, because its fixed Lambda ports 9001 to 9003 were taken by another program on the test machine; `docker compose up`, as a single `mongo:7` container on host port 27018 stood in for it; `npm run performance`; any real Gemini call (no key); and `serverless deploy`, which needs AWS credentials and is not part of the project's workflow.

The README's Quick start at this commit had four gaps, corrected alongside these documents (IMP-06):

- It went from `npm install` straight to `npm run dev`. Every handler path is under `dist/`, which only `npm run build` creates; on a fresh checkout `node dist/grpc-server.js` fails with `Cannot find module`.
- It gave MySQL as `localhost:3306` and MongoDB as `localhost:27017`; `docker-compose.yml` publishes 3307 and 27018 (lines 11 and 19).
- It asked for a global `npm i -g serverless`, which the scripts do not use and which would now install version 4.
- Its frontend `npm install` cannot start or build the app anywhere but on an Intel Mac (see [Tooling and delivery](#tooling-and-delivery)).

`backend/.env.example`, which the README copies to `backend/.env`, names `OPENAI_API_KEY` although the code reads `GEMINI_API_KEY`, and points `MONGO_URI` at port 27017. serverless-dotenv-plugin copies every `.env` key over the Serverless defaults, so with that file a `summaries` query against MongoDB on 27018 ended in "[504] - Lambda timeout" after 6 seconds; with 27018 in `.env` it answered in 346 ms (IMP-05).

## Code quality

- Protocol routing: `createUpdate` reads a top-level `protocol` argument (`resolvers.ts:110`) that the schema does not define, so it always uses HTTP. With `input.protocol: "grpc"` the call failed with axios's "Request failed with status code 500" from `/summarize`, not with the gRPC server's error (IMP-01).
- Missing route: `serverless.summarizer.yml` routes only `/summarize` and `/heavy-payload` (lines 28 and 35), so `POST /ping` gets serverless-offline's 404 "route not found" and every HTTP light test returns `success: false` (IMP-01).
- Wrong field names: `testHeavyPayload` reads `total_size_bytes` and `data_chunks` (`resolvers.ts:162-163`), which neither server returns, so the size is always null and the count 0, over both protocols (IMP-01).
- Failures shown as timings: `useStandupApi.ts` checks only for GraphQL `errors`, never the `success` flag, so a failed call still gets a duration, and with both protocols selected `PerformanceMetrics.tsx:152-158` names a winner (IMP-08).
- Duplication: the Gemini call and prompt exist twice (`summarizer.ts:11-29`, `grpc-server.ts:24-42`), and the six lab requests in `useStandupApi.ts` are each written out in full; the hook has 270 lines of code.
- Shared state: one `loading` flag drives every button and the summaries list, which shows "Loading..." during any lab test.
- Dead code and loose types: `getMySql` and `randomUUID` (`resolvers.ts:4`) are unused, as are the `concurrently` and `ts-node` dev dependencies and the frontend's `graphql` dependency. `tsc --noUnusedLocals` reports 3 unused locals in the backend and 4 in the frontend, and the gRPC client, requests and results are typed `any`. The backend compiles with `strict`; the frontend `tsconfig.json` does not set it (IMP-17).
- The gRPC `HeavyPayload` handler sends `response_metadata`, which the proto does not define, so it is dropped and `test-performance.js` prints `N/A` for the gRPC protocol and advantage (lines 78 and 79).
- `test-grpc.js:34` tells the user to run `npm run dev:grpc`, a script that does not exist.
- Ports set only in `backend/.env` do not reach `${env:...}` in `serverless.api.yml`, and `start-dev.js` passes each service only its own port: with `SUMMARIZER_PORT` changed in `.env`, the API still called port 3002 (`connect ECONNREFUSED ::1:3002`) (IMP-13).
- The gRPC server calls `server.start()` (line 138), which grpc-js 1.13 reports as deprecated on every start.
- Logging is `console` only; Gemini errors are logged in full on the server.

## Testing

At `677a38f`, `backend/src/__tests__/schema.test.ts` is the only test: it checks that the schema has `Query` and `Mutation` types. Resolvers, handlers, the gRPC server, the data generator and the frontend are untested, although `implementation_plan.md` ticks "Jest tests for GraphQL resolvers" and "Summarizer function tests" (lines 39 and 40). Jest runs ts-jest in CommonJS mode (`jest.config.js:4`), which cannot compile `resolvers.ts` because it uses `import.meta`, so resolver tests need Jest's ESM mode. IMP-01 makes that switch and adds five resolver tests, three of which fail against `677a38f`; IMP-14 covers the rest.

## Security

- Dependencies: `npm audit` reports 70 backend advisories (3 low, 13 moderate, 44 high, 10 critical). 13 are in production dependencies (3 moderate, 7 high and 3 critical: mongoose 8.17.1, protobufjs 7.5.3 through `@grpc/proto-loader`, and proxy-addr 2.0.7 through express). `npm audit fix` can clear 58 of the 70, all 13 production ones included, without a major version (IMP-03); the other 12 are in the Serverless Framework 3 tool chain and need a major upgrade (IMP-15). The frontend has 6, 5 of them high, all in its build tools (Vite 5.4.19, Rollup, esbuild, PostCSS, nanoid and source-map-js). osv-scanner reports the same critical packages.
- Secrets: gitleaks 8.30.1 found nothing in the tree or in either commit. Only local development defaults are committed: a fixed MySQL root password in `docker-compose.yml`, `backend/.env.example`, the README and the `mysql.ts` defaults, and placeholder values in the Serverless files. `.env` is ignored at the root and in `backend/`.
- Cross-origin access: the API answers any origin. A preflight from `https://example.org` got that origin back in `Access-Control-Allow-Origin`, and the POST that followed returned data. A page on any site can therefore read every stored summary and create updates, each of which sends a Gemini request with the developer's key, unless the browser stops public pages from reaching `localhost`. serverless-offline itself listens on loopback only (IMP-11).
- Network exposure while running: docker-compose publishes MySQL, MongoDB (no authentication) and LocalStack on all interfaces, and the gRPC server binds `0.0.0.0` without TLS or authentication (`grpc-server.ts:132`), so anyone on the same network can call `Summarize` with the developer's key or ask `HeavyPayload` for any size. LocalStack, which nothing uses, mounts `/var/run/docker.sock` (`docker-compose.yml:34`), which gives that container control of the Docker host (IMP-11, IMP-16).
- Input handling: GraphQL checks argument types, but `size_kb` has no upper bound and goes straight to `generateRealisticData`, so one request can make the summarizer or the gRPC server build an arbitrarily large payload in memory (IMP-09). Standup text goes into the Gemini prompt as is; that can only change the summary returned.
- At `677a38f` there is no authentication or authorization, and GraphiQL is on (`api.ts:15`). That is acceptable for a demo on one machine and not for any shared deployment.

## Performance and scalability

- Heavy payloads are about 28% of their labels: requests for 100, 500 and 1,024 KB returned 28,810, 144,005 and 295,457 bytes over HTTP. `data-generator.ts` sizes its three lists as if a user, a transaction and a log record took 10, 5 and 2 KB (lines 108, 137 and 156); the records average about 360 bytes (IMP-09).
- The two paths are not like for like. HTTP runs through serverless-offline's Lambda emulation and gRPC through a long-lived server, and the browser times the whole GraphQL request, including the hop to the API, rather than the protocol call alone (IMP-10). One sample from a client of the API on loopback took 9 and 14 ms over HTTP and 13 and 15 ms over gRPC for the 100 and 1,024 KB payloads: a smoke test, not a benchmark.
- Every API request runs in a Lambda emulation with the Serverless default timeout of 6 seconds, so an unreachable MongoDB shows up as "[504] - Lambda timeout" rather than as a connection error.
- The gRPC client sets no channel options (`resolvers.ts:29-32`), so grpc-js's default 4 MB limit on received messages applies, and payloads well beyond the page's largest (1,024 KB) would fail over gRPC but not over HTTP. Not exercised.
- `summaries` returns at most 100 documents, and the collection has no index beyond `_id`; fine at demo scale.

## Tooling and delivery

- At `677a38f` there is no CI, linter, formatter or Git hook (IMP-04 adds CI, IMP-17 a linter).
- Each package has two lockfiles, `package-lock.json` and `yarn.lock`, that disagree: npm rewrites both `yarn.lock` files when it installs, and only the frontend's `yarn.lock` lists the platform builds Vite needs.
- `frontend/package-lock.json` lists only the Intel Mac builds of esbuild and Rollup (22 of esbuild's 23 optional packages and 19 of Rollup's 21 are missing), so npm installs cannot build or start the frontend anywhere else. esbuild recovers by downloading its binary during install; Rollup does not (IMP-07).
- Deployment: none. At `677a38f` there is no workflow, and on 2026-11-28 GitHub listed no deployments, environments, Pages site, webhooks or commit statuses for the repository. The only deploy configuration is the three `serverless.*.yml` files, which are only ever run with `serverless offline`.
- The Lambda ports 9001 to 9003 are fixed in the Serverless files, so they clash with anything else listening there; on the test machine all three were taken (IMP-13).

## Documentation

- `README.md` describes the features and the GraphQL operations well. Its Quick start had the gaps listed under [Getting started](#getting-started-as-verified), and it presents 100 KB, 500 KB and 1 MB payloads that are about 28% of those sizes.
- `implementation_plan.md` ticks every phase, including resolver and summarizer tests that do not exist at `677a38f` (lines 39 and 40), "Ping Endpoints" that the HTTP service does not route (line 62) and protocol-based routing that `createUpdate` ignores (line 23) (IMP-18).
- `frontend/src/components/README.md` predates the lab: it leaves out `PerformanceTester`, `PerformanceMetrics` and `ProtocolSelector`, and its component tree has no lab (IMP-18).

## Risks and known issues

| ID | Severity | Risk | Evidence | Plan |
|-|-|-|-|-|
| R1 | High | Summaries fail with any real key: the model is shut down and the SDK unsupported | `summarizer.ts:14`, `grpc-server.ts:27`; Gemini API release notes of 2025-09-29 | IMP-02 |
| R2 | High | The HTTP versus gRPC results are wrong: the HTTP ping gets a 404, updates always go over HTTP, heavy payload sizes are empty and failed calls are shown as timings | `resolvers.ts:110` and `162-163`, `serverless.summarizer.yml`, `useStandupApi.ts`; observed on a local run | IMP-01, IMP-08 |
| R3 | High | 13 advisories in production dependencies, 3 of them critical | `npm audit --omit=dev` | IMP-03 |
| R4 | Medium | The frontend cannot be installed with npm except on an Intel Mac | `frontend/package-lock.json` | IMP-07 |
| R5 | Medium | A first run following the README failed: no build step, wrong ports, wrong key name in `.env.example` | README lines 79 to 98, `docker-compose.yml:11` and `:19`, `backend/.env.example` | IMP-05, IMP-06 |
| R6 | Medium | Pages on other sites can call the local API from the developer's browser, because CORS allows any origin, and the gRPC server and databases are open to the local network while running | CORS check under [Security](#security), `docker-compose.yml`, `grpc-server.ts:132` | IMP-11, IMP-16 |
| R7 | Medium | The runtime is past end of life: Node 18 and the `nodejs18.x` Lambda runtime | `serverless.*.yml:7`, README | IMP-12 |
| R8 | Low | Heavy payloads are about 28% of their labels, and an unbounded `size_kb` lets one request exhaust a server's memory | `data-generator.ts`, `resolvers.ts:154` | IMP-09 |
| R9 | Low | The browser's timings include the API hop, so they do not isolate the protocol | `useStandupApi.ts` | IMP-10 |
| R10 | Low | Port settings in `.env` do not reach the API, and the fixed Lambda ports clash | `serverless.api.yml:16` and `:25`, `start-dev.js` | IMP-13 |
| R11 | Low | `express-graphql` is no longer maintained, and GraphiQL is always on | `api.ts`, npm deprecation notice | IMP-15 |

## Strengths

- Small and readable: 1,770 lines of TypeScript and 225 of JavaScript (cloc), split cleanly into handlers, library code and React components.
- One `.proto` file drives the gRPC server and client, and one data generator feeds both protocols, so each path carries the same payload.
- Everything except Gemini runs on one machine without a network. With IMP-01's change, the light test, the heavy tests and update routing work over both protocols against a local MongoDB.
- The backend compiles with strict TypeScript, and the React components are small and typed.

Next: [IMPROVEMENT_PLAN_DETAILED.md](IMPROVEMENT_PLAN_DETAILED.md).
