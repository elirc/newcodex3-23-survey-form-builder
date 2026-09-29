# Survey/Form Builder Upskill Lab

This guide turns the survey builder into a training lab for dynamic schemas, JSONB persistence, conditional rendering, response validation, analytics, CSV export, and full-stack interview answers about form-builder systems.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/survey-form-builder-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/survey-form-builder-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/survey-form-builder-server` | Inferred, not run |
| Typecheck | `npm run typecheck -w @learning/survey-form-builder-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma) - JSONB form schemas and responses.
2. [forms/schema.ts](../server/src/forms/schema.ts) - dynamic form contract.
3. [conditions.ts](../server/src/forms/conditions.ts) - conditional visibility engine.
4. [validate.ts](../server/src/responses/validate.ts) - response validation against schema.
5. [forms/service.ts](../server/src/forms/service.ts) - owner form CRUD and publish.
6. [responses/service.ts](../server/src/responses/service.ts) - public response collection, analytics, JSONB query.
7. [csv.ts](../server/src/exports/csv.ts) - CSV export.
8. [App.tsx](../client/src/App.tsx) - builder UI state and reorder logic.

Fast win: add a new `email` question type on paper. List every file that must change before touching code: schema parser, validator, renderer, CSV export, analytics behavior, seed data, and docs.

## System Map

```text
React builder state
  -> form schema API
    -> zod schema parser
      -> JSONB Form.schema

Public respondent
  -> response API
    -> conditional visibility + validation
      -> JSONB FormResponse.answers
        -> results summary / JSONB filter / CSV export
```

| Layer | Owns | Anchors | Must not own |
| --- | --- | --- | --- |
| Builder UI | Question ordering and preview | [App.tsx](../client/src/App.tsx) | Server schema authority |
| Schema parser | Valid question types and conditional references | [forms/schema.ts](../server/src/forms/schema.ts) | Database writes |
| Conditional engine | Visibility decisions | [conditions.ts](../server/src/forms/conditions.ts) | Persistence |
| Response validator | Required/type/range/choice checks | [validate.ts](../server/src/responses/validate.ts) | UI layout |
| Services | Owner access, public submission, analytics | [forms/service.ts](../server/src/forms/service.ts), [responses/service.ts](../server/src/responses/service.ts) | Client-only assumptions |
| Export | CSV serialization | [csv.ts](../server/src/exports/csv.ts) | Response validation |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Form schema | JSON definition of questions and logic | [forms/schema.ts](../server/src/forms/schema.ts), [schema.prisma](../server/prisma/schema.prisma) |
| Question type | Text, choice, or rating field | [forms/schema.ts](../server/src/forms/schema.ts) |
| Conditional logic | `visibleWhen` rule controlling visibility | [conditions.ts](../server/src/forms/conditions.ts) |
| Response answers | JSON map from question id to answer | [validate.ts](../server/src/responses/validate.ts), [schema.prisma](../server/prisma/schema.prisma) |
| Results summary | Aggregated counts/averages | [responses/service.ts](../server/src/responses/service.ts) |
| CSV export | Spreadsheet-safe response extraction | [csv.ts](../server/src/exports/csv.ts) |

## Key Flows

### Flow: Create Or Update Form Schema

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Route | API | [forms/routes.ts](../server/src/forms/routes.ts) | Accepts title and unknown schema | Unknown input must be parsed |
| Parse | Schema | [forms/schema.ts](../server/src/forms/schema.ts) | Validates discriminated union | Adding type requires all layers |
| Cross-field validation | Schema | [forms/schema.ts](../server/src/forms/schema.ts) | Ensures unique question ids and valid conditions | Bad condition can hide required question forever |
| Persist | Service | [forms/service.ts](../server/src/forms/service.ts) | Stores schema JSON | No schema version migration yet |

### Flow: Public Response Collection

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Public form lookup | Service | [forms/service.ts](../server/src/forms/service.ts) | Only published forms are returned | Draft leak |
| Validation | Service/helper | [responses/service.ts](../server/src/responses/service.ts), [validate.ts](../server/src/responses/validate.ts) | Validates answers against schema | Client can bypass UI |
| Conditional logic | Helper | [conditions.ts](../server/src/forms/conditions.ts) | Skips hidden questions | Hidden required questions |
| Persist | DB | [schema.prisma](../server/prisma/schema.prisma) | Stores answers JSON | Need size limits and abuse controls |

### Flow: Conditional Rendering

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Evaluate | Helper | [conditions.ts](../server/src/forms/conditions.ts) | Compares answer to condition value | Type mismatch |
| Validate | Response | [validate.ts](../server/src/responses/validate.ts) | Only validates visible questions | Condition loops if schema grows |
| UI preview | Client | [App.tsx](../client/src/App.tsx) | Currently previews selected question | Builder needs same engine later |

### Flow: Results Dashboard

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Owner check | Service | [responses/service.ts](../server/src/responses/service.ts) | Loads form by owner id | IDOR |
| Aggregate | Service | [responses/service.ts](../server/src/responses/service.ts) | Counts choices, averages ratings | Slow if responses grow |
| Query JSONB | Service | [responses/service.ts](../server/src/responses/service.ts) | Filters by answer key/value | Needs GIN/expression index |

### Flow: CSV Export

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Owner check | Export | [csv.ts](../server/src/exports/csv.ts) | Ensures form owner | Data leak |
| Header | Export | [csv.ts](../server/src/exports/csv.ts) | Uses question ids as columns | Stable IDs matter |
| Escape | Export | [csv.ts](../server/src/exports/csv.ts) | Quotes values and doubles quotes | CSV injection mitigation incomplete |

## Stack Mastery

**Dynamic schemas with TypeScript:** [forms/schema.ts](../server/src/forms/schema.ts) uses a discriminated union so question-specific fields are typed. Junior answer: "zod validates JSON." Mid-level answer: "question type narrows allowed fields." Senior answer: "schema versioning, migrations, and renderer compatibility matter."

**JSONB persistence:** [schema.prisma](../server/prisma/schema.prisma) stores `schema` and `answers` as JSON. Strong answer includes flexibility vs query/index complexity.

**Conditional engines:** [conditions.ts](../server/src/forms/conditions.ts) keeps visibility deterministic. Senior answer mentions cycles, dependency graphs, and server/client parity.

**React builder state:** [App.tsx](../client/src/App.tsx) demonstrates reorder state. Pitfall: builder UI shape should not become the API contract by accident.

## Pattern Cards

### Pattern: Discriminated Dynamic Schema

**Problem:** Store flexible question definitions without losing type safety.
**Real example:** [forms/schema.ts](../server/src/forms/schema.ts).
**Second example:** UI union in [App.tsx](../client/src/App.tsx).
**Failure modes:** `any` schemas, missing renderer support, invalid conditions.
**Drill:** Add a date question type and list all required changes.

### Pattern: Server-Side Response Validation

**Problem:** Public clients can bypass UI constraints.
**Real example:** [validate.ts](../server/src/responses/validate.ts).
**Second example:** called by [responses/service.ts](../server/src/responses/service.ts).
**Failure modes:** trusting hidden inputs or client-only required checks.

### Pattern: Conditional Visibility Engine

**Problem:** Reuse logic across preview, public form, and validation.
**Real example:** [conditions.ts](../server/src/forms/conditions.ts).
**Failure modes:** client and server engines diverge.

### Pattern: Stable Question IDs

**Problem:** Answers need durable keys even when labels change.
**Real example:** IDs in [forms/schema.ts](../server/src/forms/schema.ts), CSV columns in [csv.ts](../server/src/exports/csv.ts).
**Failure modes:** using label text as answer key.

### Pattern: JSONB Analytics Query

**Problem:** Filter dynamic answer payloads.
**Real example:** [responses/service.ts](../server/src/responses/service.ts).
**Failure modes:** slow unindexed scans, unsafe raw SQL, type mismatch.

## Code Reading Gym

Annotation drills:

1. Annotate [forms/schema.ts](../server/src/forms/schema.ts): discriminated union and cross-question validation.
2. Annotate [conditions.ts](../server/src/forms/conditions.ts): inputs, output, failure modes.
3. Annotate [validate.ts](../server/src/responses/validate.ts): required, type, choice, rating logic.
4. Annotate [responses/service.ts](../server/src/responses/service.ts): analytics and JSONB query.
5. Annotate [csv.ts](../server/src/exports/csv.ts): escaping and stable columns.
6. Annotate [App.tsx](../client/src/App.tsx): reorder logic and immutable updates.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.formResponse.create({ data: { formId, answers: req.body.answers } });
```

Better shape: load published form, parse schema, validate answers with [validate.ts](../server/src/responses/validate.ts), then persist through [responses/service.ts](../server/src/responses/service.ts).

Review kata: a PR adds a new `date` question to the UI only. Blocking finding: server schema/validator/export/results are not updated.

## Quality Engineering

Testing recipes:

- Schema parser rejects duplicate question ids.
- Schema parser rejects `visibleWhen.questionId` that does not exist.
- Response validation rejects invalid choice option.
- Hidden required question is not required.
- Results summary counts choices and averages ratings.
- JSONB filter only returns owner-visible form responses.
- CSV export escapes quotes and keeps stable column order.
- UI reorder preserves all questions exactly once.

Debug scenarios:

1. Conditional question never appears: inspect [forms/schema.ts](../server/src/forms/schema.ts) reference validation and [conditions.ts](../server/src/forms/conditions.ts).
2. Public response accepted with invalid option: inspect [validate.ts](../server/src/responses/validate.ts).
3. Results dashboard is slow: inspect aggregation in [responses/service.ts](../server/src/responses/service.ts) and JSONB indexes in [schema.prisma](../server/prisma/schema.prisma).
4. CSV columns shift after label edit: inspect [csv.ts](../server/src/exports/csv.ts), which uses ids.
5. Draft form receives public responses: inspect [forms/service.ts](../server/src/forms/service.ts) public lookup.

Security checklist:

- Public form lookup must require published status.
- Response payloads need size/rate limits.
- CSV export must be owner-scoped.
- CSV injection mitigation should prefix dangerous spreadsheet formulas if exporting user content.
- JSONB raw queries must use parameter interpolation.
- Do not trust UI conditional logic without server validation.

## Contribution Practice

Good first tickets:

1. Add email question type. Anchors: [forms/schema.ts](../server/src/forms/schema.ts), [validate.ts](../server/src/responses/validate.ts), [App.tsx](../client/src/App.tsx).
2. Add CSV formula-injection guard. Anchor: [csv.ts](../server/src/exports/csv.ts).
3. Add empty results state. Anchor: [responses/service.ts](../server/src/responses/service.ts).
4. Add builder required toggle. Anchor: [App.tsx](../client/src/App.tsx).
5. Add schema parser tests. Anchor: [forms/schema.ts](../server/src/forms/schema.ts).

Mid-level tickets:

1. Add form schema version migrations.
2. Add branching preview using the same conditional engine.
3. Add response pagination and dashboard charts.
4. Add expression/GIN indexes for common JSONB filters.

Senior projects:

1. Design a safe plugin system for custom question types.
2. Design analytics pre-aggregation for high-volume forms.
3. Design schema versioning with old responses and new builders.
4. Design abuse prevention for public forms.

## Interview Prep From This App

Language/runtime:

- Explain discriminated unions using [forms/schema.ts](../server/src/forms/schema.ts).
- Why is `Record<string, string | number | null>` safer than `any` for answers?

Database:

- Explain JSONB tradeoffs. Junior: flexible storage. Mid-level: validation and querying. Senior: indexing, migrations, versioning, and analytics scale.

System design:

- Design Typeform-lite. Junior: questions and responses. Mid-level: schema validation, conditional logic, dashboards. Senior: versioned schemas, public abuse prevention, exports, analytics indexes, renderer compatibility.

Code review:

- What would you block if a PR stores responses without calling [validate.ts](../server/src/responses/validate.ts)?

Behavioral:

- "Tell me about designing for future change." Use question-type extensibility and schema versioning as the example.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| No schema version migration path | schema has version but no migrator | Old forms may break new renderer | High | Add versioned migrators |
| Results aggregation loads all responses | [responses/service.ts](../server/src/responses/service.ts) | Slow dashboards | High | Paginate/pre-aggregate |
| CSV formula injection not fully mitigated | [csv.ts](../server/src/exports/csv.ts) | Spreadsheet risk | Medium | Prefix formula-like cells |
| Client/server conditional engines can diverge | UI does not reuse [conditions.ts](../server/src/forms/conditions.ts) | Inconsistent response behavior | Medium | Share engine package |

## Verification Notes

Created and inspected on 2026-07-04. Commands were limited to filesystem writes/reads; no installs, builds, JSONB queries, CSV exports, or tests were run.
