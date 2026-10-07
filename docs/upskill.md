# Survey/Form Builder Upskill Lab

This guide turns the survey builder into a training lab for dynamic schemas, JSONB persistence, conditional logic, server-side response validation, analytics queries, and CSV export. It is written for a junior engineer working toward mid-level ownership: every claim points at a line you can open, and every exercise has a **Check** you can run or grep.

## Contents

1. [Before You Start](#before-you-start)
2. [System Map](#system-map)
3. [The Request Lifecycle](#the-request-lifecycle)
4. [Endpoint Catalog](#endpoint-catalog)
5. [Feature Traces](#feature-traces)
6. [Concept Chapters](#concept-chapters)
7. [Senior Review Findings](#senior-review-findings)
8. [Debugging Scenarios](#debugging-scenarios)
9. [Exercise Ladder](#exercise-ladder)
10. [Compared With The .NET Twin](#compared-with-the-net-twin)
11. [Interview Prep From This Code](#interview-prep-from-this-code)
12. [Verification Notes](#verification-notes)

## Before You Start

This repo is a standalone copy of `apps/23-survey-form-builder` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Three things it needs live only in that parent:

- `@learning/shared` ([packages/shared](https://github.com/elirc/newcodex3/tree/main/packages/shared)) supplies `asyncRoute`, `errorHandler` ([http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts)), `requireAuth` and `SessionUser` ([rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts)), and `ValidationError` / `NotFoundError` ([errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts)).
- [server/tsconfig.json](../server/tsconfig.json) and [client/tsconfig.json](../client/tsconfig.json) extend `../../../tsconfig.base.json`.
- The `-w` workspace commands need the monorepo root `package.json`.

The server also needs PostgreSQL (`DATABASE_URL`, [schema.prisma](../server/prisma/schema.prisma#L5-L8)). There is no `prisma/migrations` folder and no test file, even though [server/package.json](../server/package.json#L9) declares `vitest run`.

**Inferred commands (not run; they only work from the newcodex3 root):**

| Goal | Command |
| --- | --- |
| Install all workspaces | `npm install` |
| Run API (port 4023 unless `PORT` is set, [index.ts](../server/src/index.ts#L21)) | `npm run dev -w @learning/survey-form-builder-server` |
| Run UI (Vite) | `npm run dev -w @learning/survey-form-builder-client` |
| Seed (needs `DATABASE_URL` and a pushed schema) | `npm run seed -w @learning/survey-form-builder-server` |
| Typecheck | `npm run typecheck -w @learning/survey-form-builder-server` |

Everything below is checkable without installing anything. Exercises that execute logic copy a pure function out of the source into a scratch `.mjs` file (types removed) and run it with `node --test`. Node 18 or newer is enough.

## System Map

```text
client/src/App.tsx            builder mock: local state, move up/down, hard-coded results bars, no fetch

server/src/index.ts           helmet, cors, json(2mb), header-based demo user, /health, routes, errorHandler
  -> forms/routes.ts          9 routes; zod on 3 of them; requireAuth on the 7 owner routes
     -> forms/service.ts      create / update schema / publish / public lookup / list   (Prisma)
        -> forms/schema.ts    zod discriminated union + parseFormDefinition cross-checks
     -> responses/service.ts  submit / results / JSONB filter                          (Prisma + $queryRaw)
        -> responses/validate.ts   per-question checks, skipping hidden questions
           -> forms/conditions.ts  isQuestionVisible: equals / notEquals
     -> exports/csv.ts        owner-scoped export, quote-everything escaping
```

File inventory (line counts by `wc -l`):

| File | Lines | Role |
| --- | --- | --- |
| [server/src/index.ts](../server/src/index.ts) | 23 | App wiring and the demo identity |
| [server/src/forms/routes.ts](../server/src/forms/routes.ts) | 55 | HTTP surface |
| [server/src/forms/schema.ts](../server/src/forms/schema.ts) | 56 | The form-definition contract |
| [server/src/forms/service.ts](../server/src/forms/service.ts) | 44 | Form lifecycle |
| [server/src/forms/conditions.ts](../server/src/forms/conditions.ts) | 13 | Visibility engine |
| [server/src/responses/validate.ts](../server/src/responses/validate.ts) | 25 | Answer validation |
| [server/src/responses/service.ts](../server/src/responses/service.ts) | 60 | Submission and analytics |
| [server/src/exports/csv.ts](../server/src/exports/csv.ts) | 29 | CSV export |
| [server/prisma/schema.prisma](../server/prisma/schema.prisma) | 52 | `User`, `Form`, `FormResponse`, `FormStatus` |
| [server/prisma/seed.ts](../server/prisma/seed.ts) | 36 | One published form, two responses |
| [client/src/App.tsx](../client/src/App.tsx) | 68 | Builder mock |

| Layer | Owns | Must not own |
| --- | --- | --- |
| Builder UI | Question order and preview | The schema contract (the server re-parses everything) |
| Schema parser | Allowed question shapes, unique ids, condition targets | Database writes |
| Conditional engine | One boolean per question | Persistence, error messages |
| Validator | Required / type / option / range checks | Visibility rules (it delegates to the engine) |
| Services | Ownership filters, status filters, persistence | HTTP status codes (they throw `AppError` subclasses) |
| Export | Column order and escaping | Validation |

## The Request Lifecycle

Every request passes through [index.ts](../server/src/index.ts) in this order:

1. `helmet()` ([L9](../server/src/index.ts#L9)) sets security headers.
2. `cors(...)` ([L10](../server/src/index.ts#L10)) allows one origin, `WEB_ORIGIN` or `http://localhost:5173`, with credentials.
3. `express.json({ limit: "2mb" })` ([L11](../server/src/index.ts#L11)) parses JSON bodies up to 2 MB.
4. A demo-identity middleware ([L12-L15](../server/src/index.ts#L12-L15)) **always** sets `req.user`:

   ```ts
   req.user = { id: req.header("x-user-id") ?? "form-owner-1", email: req.header("x-user-email") ?? "owner@example.com", roles: ["member"] };
   ```

5. Routes under `/api/forms` ([L18](../server/src/index.ts#L18)).
6. The shared `errorHandler` ([L19](../server/src/index.ts#L19)).

Two consequences follow directly from step 4:

- `requireAuth` ([rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts)) only returns 401 when `req.user` is missing. Here it is never missing, so the 401 branch is unreachable.
- Identity is whatever the caller types into `x-user-id`. With no header you are the seeded owner `form-owner-1` ([seed.ts](../server/prisma/seed.ts#L10)).

### How errors become status codes

The shared `errorHandler` has exactly two branches: an `AppError` becomes its own `statusCode` with `{ error, message, meta }`; **anything else** becomes `500 { error: "INTERNAL_SERVER_ERROR" }`. Mapping every error source in this app:

| Error source | Thrown where | Class | Response |
| --- | --- | --- | --- |
| Duplicate question ids | [schema.ts L49](../server/src/forms/schema.ts#L49) | `ValidationError` | 400 `VALIDATION_ERROR` |
| Condition points at unknown question | [schema.ts L51-L53](../server/src/forms/schema.ts#L51-L53) | `ValidationError` | 400 with `meta.questionId` |
| Invalid answers | [validate.ts L24](../server/src/responses/validate.ts#L24) | `ValidationError` | 400 with `meta.errors` per question |
| Form missing or not yours | [forms/service.ts L26](../server/src/forms/service.ts#L26), [L32](../server/src/forms/service.ts#L32) | `NotFoundError` | 404 |
| Slug missing or not published | [forms/service.ts L38](../server/src/forms/service.ts#L38) | `NotFoundError` | 404 |
| Any zod `.parse` failure (unknown question type, missing label, `title: ""`, boolean answer, missing `questionId` query) | [schema.ts L47](../server/src/forms/schema.ts#L47), [routes.ts L20](../server/src/forms/routes.ts#L20), [L29](../server/src/forms/routes.ts#L29), [L45-L46](../server/src/forms/routes.ts#L45-L46) | `ZodError` | **500** |
| Malformed JSON body or body over 2 MB | `express.json` | body-parser error | **500** (the handler ignores the error's own `status`) |
| Slug unique violation | `prisma.form.create`, [forms/service.ts L13](../server/src/forms/service.ts#L13) | Prisma `P2002` | **500** |

So the app is half-consistent: its *own* cross-field checks return a clean 400, while the zod structural checks that run one line earlier return a 500. That split is Finding 1.

## Endpoint Catalog

All paths are under `/api/forms` ([routes.ts](../server/src/forms/routes.ts)).

| Method + path | Lines | Auth | Input validation | Service |
| --- | --- | --- | --- | --- |
| `GET /public/:slug` | [L15-L17](../server/src/forms/routes.ts#L15-L17) | none | none | `getPublicForm` |
| `POST /public/:slug/responses` | [L19-L22](../server/src/forms/routes.ts#L19-L22) | none | zod: `answers` record of string/number/null, optional `respondent` | `submitResponse` |
| `GET /` | [L24-L26](../server/src/forms/routes.ts#L24-L26) | `requireAuth` | none | `listOwnerForms` |
| `POST /` | [L28-L30](../server/src/forms/routes.ts#L28-L30) | `requireAuth` | zod `formInput`: `title` min 1, `schema` unknown | `createForm` |
| `PUT /:formId/schema` | [L32-L34](../server/src/forms/routes.ts#L32-L34) | `requireAuth` | **none at the route**; `req.body.schema` passed raw | `updateFormSchema` |
| `POST /:formId/publish` | [L36-L38](../server/src/forms/routes.ts#L36-L38) | `requireAuth` | none | `publishForm` |
| `GET /:formId/results` | [L40-L42](../server/src/forms/routes.ts#L40-L42) | `requireAuth` | none | `getResults` |
| `GET /:formId/results/filter?questionId=&value=` | [L44-L48](../server/src/forms/routes.ts#L44-L48) | `requireAuth` | zod strings | `queryResponsesByAnswer` |
| `GET /:formId/export.csv` | [L50-L53](../server/src/forms/routes.ts#L50-L53) | `requireAuth` | none | `exportResponsesCsv` |

There is no endpoint to archive, unpublish, delete a form, or read a single response. `GET /health` ([index.ts L17](../server/src/index.ts#L17)) sits outside the router.

## Feature Traces

### Trace 1: Create a form

`POST /api/forms` with `{ "title": "Product Feedback", "schema": { "version": 1, "questions": [...] } }`.

1. [routes.ts L29](../server/src/forms/routes.ts#L29) parses the body with `formInput` ([L10-L13](../server/src/forms/routes.ts#L10-L13)). `schema: z.unknown()` accepts anything; validation of the schema is deferred to the service.
2. [forms/service.ts L12](../server/src/forms/service.ts#L12) calls `parseFormDefinition(input.schema)`.
3. [schema.ts L47](../server/src/forms/schema.ts#L47) runs `formSchema.parse`. The output is **normalized**: `required` defaults to `false` ([L15](../server/src/forms/schema.ts#L15)), rating `min`/`max` default to 1 and 5 ([L31-L32](../server/src/forms/schema.ts#L31-L32)), and keys not declared in the zod objects are stripped (zod's default for `z.object`).
4. [L48-L49](../server/src/forms/schema.ts#L48-L49): ids go into a `Set`; a size mismatch means a duplicate.
5. [L50-L54](../server/src/forms/schema.ts#L50-L54): each `visibleWhen.questionId` must be an id in the same form. Nothing checks that it points at an *earlier* question, at a *different* question, or that `value` has a type the target question can produce.
6. [forms/service.ts L13-L20](../server/src/forms/service.ts#L13-L20) creates the row. `ownerId` comes from `req.user`, which comes from the header. `slug` comes from `slugify` ([L7-L9](../server/src/forms/service.ts#L7-L9)): lowercase, non-alphanumerics collapsed to `-`, edge dashes trimmed, then `-` plus `Date.now()` in base 36. `schema` stores the **parsed** definition, not the raw input. `status` takes the database default `DRAFT` ([schema.prisma L30](../server/prisma/schema.prisma#L30)).
7. Route returns `201 { form }`.

### Trace 2: Update a form's schema

`PUT /api/forms/:formId/schema` with `{ "schema": {...} }`.

1. [routes.ts L33](../server/src/forms/routes.ts#L33) passes `req.body.schema` without a route-level zod object, so a body with no `schema` key reaches the parser as `undefined`, and the `ZodError` becomes a 500.
2. [forms/service.ts L24](../server/src/forms/service.ts#L24) parses **before** the ownership check at [L25-L26](../server/src/forms/service.ts#L25-L26). A non-owner sending an invalid schema gets a 400 or 500 instead of the 404 an owner check would give.
3. [L27](../server/src/forms/service.ts#L27) overwrites `schema` regardless of `status`. A published form with responses can have questions removed, options renamed, or its rating range changed, and nothing records which definition each stored response was validated against. The `version` field is whatever the client sends.

### Trace 3: Publish

`POST /api/forms/:formId/publish` loads the owner's form ([forms/service.ts L31-L32](../server/src/forms/service.ts#L31-L32)) and sets `status: "PUBLISHED"` ([L33](../server/src/forms/service.ts#L33)). There is no check on the current status, so `ARCHIVED -> PUBLISHED` and `PUBLISHED -> PUBLISHED` both succeed. `ARCHIVED` is declared in the enum ([schema.prisma L13](../server/prisma/schema.prisma#L13)) and never written by any server file.

### Trace 4: Respondent loads a public form

`GET /api/forms/public/:slug` calls `getPublicForm` ([forms/service.ts L36-L40](../server/src/forms/service.ts#L36-L40)): `findFirst` with `{ slug, status: "PUBLISHED" }`, so drafts and archived forms are 404. The response is a hand-picked projection (`id`, `title`, `slug`, `schema`), which keeps `ownerId` and timestamps out of the public payload. The stored schema is re-parsed on every read.

### Trace 5: Submit a response

`POST /api/forms/public/product-feedback/responses` with `{ "answers": { "role": "designer", "rating": 3, "followup": "More templates" }, "respondent": "b@example.com" }`.

1. [routes.ts L20](../server/src/forms/routes.ts#L20): zod requires `answers` to be a record whose values are string, number, or null. A boolean or nested object is a `ZodError`, so a 500.
2. [responses/service.ts L10](../server/src/responses/service.ts#L10) reuses `getPublicForm`, so the published-only rule is enforced in one place.
3. [L11](../server/src/responses/service.ts#L11) calls `validateAnswers`. For each question in definition order ([validate.ts L8](../server/src/responses/validate.ts#L8)):
   - hidden questions are skipped entirely ([L9](../server/src/responses/validate.ts#L9));
   - a required visible question with `undefined`, `null`, or `""` is an error ([L12-L15](../server/src/responses/validate.ts#L12-L15));
   - an optional empty answer is skipped ([L17](../server/src/responses/validate.ts#L17));
   - type checks per question type ([L19-L21](../server/src/responses/validate.ts#L19-L21)).
   Errors are **collected** into one object and thrown once ([L24](../server/src/responses/validate.ts#L24)), so a client gets every problem in one round trip.
4. [responses/service.ts L13-L19](../server/src/responses/service.ts#L13-L19) stores `input.answers` as given: answers to hidden questions and keys that match no question are persisted too, because the validator only walks the definition.
5. `201 { response }`. `respondent` is free text the caller chose; nothing verifies it.

With the seed form, `followup` is visible only when `rating === 3` ([seed.ts L22](../server/prisma/seed.ts#L22)). Strict equality matters: `rating: "3"` (a string) would hide `followup` and also fail the rating check.

### Trace 6: Results dashboard

`GET /api/forms/:formId/results` runs `getResults` ([responses/service.ts L22-L47](../server/src/responses/service.ts#L22-L47)):

1. [L23](../server/src/responses/service.ts#L23) loads the owner's form **with every response** (`include: { responses: true }`, no `take`).
2. [L25](../server/src/responses/service.ts#L25) re-parses the current definition; old responses are interpreted through today's schema.
3. Per question:
   - `choice` ([L28-L35](../server/src/responses/service.ts#L28-L35)): a counts object pre-filled with every current option id at 0; answers whose id is no longer an option are silently ignored.
   - `rating` ([L37-L41](../server/src/responses/service.ts#L37-L41)): average of numeric answers, `null` when there are none, plus `count`.
   - `text` ([L43](../server/src/responses/service.ts#L43)): count of responses where the answer is **truthy**.
4. Returns `{ responseCount, summary }`.

For the seed data the expected summary is: `role` counts `{ engineer: 1, designer: 1 }`; `rating` average 4 with count 2; `followup` count 1. Exercise 6 has you confirm this by running the loop.

### Trace 7: JSONB filter

`GET /api/forms/:formId/results/filter?questionId=role&value=designer`:

1. Both query params are zod strings ([routes.ts L45-L46](../server/src/forms/routes.ts#L45-L46)); a missing one is a 500.
2. Owner check ([responses/service.ts L50-L51](../server/src/responses/service.ts#L50-L51)).
3. Tagged-template `$queryRaw` ([L53-L59](../server/src/responses/service.ts#L53-L59)). Each `${...}` becomes a bound parameter, not string concatenation, so `questionId` and `value` cannot inject SQL. `answers ->> $2` extracts the key as **text**, so `value=3` matches a stored number `3`. Results are capped at 100, newest first. The returned rows contain `id` and `answers` only.

### Trace 8: CSV export

`GET /api/forms/:formId/export.csv` runs `exportResponsesCsv` ([csv.ts L12-L29](../server/src/exports/csv.ts#L12-L29)):

1. Owner check with all responses included ([L13-L14](../server/src/exports/csv.ts#L13-L14)); no `orderBy`, so row order is whatever Postgres returns.
2. Header: `submittedAt`, `respondent`, then current question ids ([L16](../server/src/exports/csv.ts#L16)). Ids, not labels, so renaming a label never shifts columns. Removing a question does remove its column, including historical answers to it.
3. Every cell goes through `escapeCsv` ([L7-L10](../server/src/exports/csv.ts#L7-L10)): wrap in double quotes, double any inner quote. Because every cell is quoted, commas and newlines inside answers are safe.
4. Lines joined with `\n` ([L28](../server/src/exports/csv.ts#L28)); RFC 4180 specifies CRLF, though most spreadsheet tools accept LF.
5. [routes.ts L52](../server/src/forms/routes.ts#L52) sets `content-type: text/csv` but no `content-disposition`, so a browser may display the CSV rather than download it.

### Trace 9: The builder UI

[App.tsx](../client/src/App.tsx) never calls the API. It keeps a local copy of the seed questions ([L8-L12](../client/src/App.tsx#L8-L12)) whose union type ([L3-L6](../client/src/App.tsx#L3-L6)) has no `visibleWhen`, so the UI cannot express conditional logic yet. `moveQuestion` ([L20-L30](../client/src/App.tsx#L20-L30)) is a correct immutable reorder: copy, splice out, splice in, and return the same array reference when the move is out of bounds so React skips the re-render. The results panel ([L60-L65](../client/src/App.tsx#L60-L65)) is hard-coded widths, and "Export CSV" has no click handler.

## Concept Chapters

### 1. Discriminated unions: one field decides the shape

[schema.ts L10-L35](../server/src/forms/schema.ts#L10-L35) declares three object shapes that share `id`, `label`, `required`, `visibleWhen`, and differ by `type`. `z.discriminatedUnion("type", [...])` reads `type` first and validates against exactly one branch, which gives two benefits:

- **Better errors.** An unknown `type` fails with one "invalid discriminator" issue instead of three branch failures.
- **Type narrowing.** `z.infer` ([L43](../server/src/forms/schema.ts#L43)) produces a TypeScript union. Inside `if (question.type === "choice")` ([responses/service.ts L28](../server/src/responses/service.ts#L28)) the compiler knows `question.options` exists; inside the rating branch it knows `min` and `max` exist ([validate.ts L21](../server/src/responses/validate.ts#L21)).

The same idea appears by hand in the client ([App.tsx L3-L6](../client/src/App.tsx#L3-L6)) and in the JSX conditionals at [L54-L56](../client/src/App.tsx#L54-L56). The two unions are maintained separately; nothing forces them to agree.

**What the union does not express:** relationships between fields. `min <= max`, unique option ids, and "condition value type matches the target question" are all cross-field rules that need code like [L48-L54](../server/src/forms/schema.ts#L48-L54) or zod's `superRefine`. The repo implements two of these rules and skips the rest (Findings 5 and 6).

### 2. Parse, don't validate

`parseFormDefinition(value: unknown): FormDefinition` takes untrusted input and returns a typed, normalized value or throws. Notice where the parse happens:

- on write, before storing ([forms/service.ts L12](../server/src/forms/service.ts#L12), [L24](../server/src/forms/service.ts#L24));
- on every read that needs the definition ([L39](../server/src/forms/service.ts#L39), [responses/service.ts L25](../server/src/responses/service.ts#L25), [csv.ts L15](../server/src/exports/csv.ts#L15)).

Reading-side parsing is defensive: a `Json` column is typed `JsonValue` by Prisma, so parsing is the honest way to get a `FormDefinition` back. The cost is that a schema change (say, making `options` require `.min(2)`) would make **old stored forms** fail to parse and turn every read of them into a 500. That is the practical reason form builders version their schema documents and write migrators per version, which is what `version: z.number()` ([L38](../server/src/forms/schema.ts#L38)) hints at but never uses.

### 3. JSONB: flexible rows, deliberate indexes

Prisma's `Json` type maps to `jsonb` on PostgreSQL. Both `Form.schema` ([schema.prisma L31](../server/prisma/schema.prisma#L31)) and `FormResponse.answers` ([L43](../server/prisma/schema.prisma#L43)) use it, which is why one table can hold forms with any question set.

The index story is worth studying because the comment and the code disagree:

- The comment ([L50-L52](../server/prisma/schema.prisma#L50-L52)) suggests `CREATE INDEX ... USING GIN (answers)` and querying with `answers @> '{"questionId":"value"}'`.
- The code ([responses/service.ts L56](../server/src/responses/service.ts#L56)) filters with `answers ->> key = value`.

A default GIN index on a `jsonb` column (operator class `jsonb_ops`) accelerates containment and key-existence operators such as `@>` and `?`. It does not accelerate `->> key = value` comparisons; those need an expression index on that exact key, e.g. `CREATE INDEX ON "FormResponse" ((answers ->> 'role'))`, which only works when the key is known ahead of time. Here the key is user-chosen, so the comment's `@>` approach is the one that can use a single index. The catch is types: `@>` compares JSON values, so `{"rating": 3}` and `{"rating": "3"}` are different, whereas `->>` compares text.

In this repo the query is still bounded by `"formId" = $1` and the `@@index([formId, submittedAt])` ([L47](../server/prisma/schema.prisma#L47)), so Postgres can narrow to one form's rows first. For a form with a few thousand responses that is fine; the index question becomes real at high volume.

### 4. The conditional engine and its edge semantics

[conditions.ts](../server/src/forms/conditions.ts) is 13 lines and worth knowing exactly:

- No `visibleWhen` means visible ([L4](../server/src/forms/conditions.ts#L4)).
- `equals` is `===` ([L7](../server/src/forms/conditions.ts#L7)); anything else falls through to `!==` ([L8](../server/src/forms/conditions.ts#L8)). Because zod restricts `operator` to two values ([schema.ts L6](../server/src/forms/schema.ts#L6)), the fall-through is safe today; adding a third operator to the enum without editing [L8](../server/src/forms/conditions.ts#L8) would silently treat it as `notEquals`.
- Strict equality means `3 !== "3"`. Condition `value` may be a boolean ([schema.ts L7](../server/src/forms/schema.ts#L7)) but answers can never be booleans ([routes.ts L20](../server/src/forms/routes.ts#L20), [schema.ts L44](../server/src/forms/schema.ts#L44)), so a boolean `equals` condition is always hidden and a boolean `notEquals` is always shown.
- The engine reads the **raw answers map**, not "answers to visible questions". If A is hidden, a stale answer to A can still make B visible. Chained conditions therefore need either evaluation in order with hidden answers cleared, or a dependency graph.
- A question can reference itself. `parseFormDefinition` only checks the id exists ([schema.ts L51](../server/src/forms/schema.ts#L51)), and a question's own id is in the set.

### 5. Server-side validation of dynamic payloads

The public endpoint is the trust boundary: the UI can be bypassed with `curl`. [validate.ts](../server/src/responses/validate.ts) gets three things right that are worth copying into other projects:

1. It validates against the **stored** definition, loaded server-side by slug, not a definition the client sends.
2. It applies visibility **before** required-ness, so a hidden required question does not block submission.
3. It accumulates every error into `{ [questionId]: message }` and throws once, which maps cleanly onto a form UI.

Its gaps are about what it does not look at: extra keys, answers to hidden questions, integer-ness of ratings, and text length (Findings 4 and 7).

### 6. CSV as an output format and an attack surface

`escapeCsv` quotes every cell and doubles inner quotes ([csv.ts L9](../server/src/exports/csv.ts#L9)), which is enough for correct parsing. Formula injection is a separate concern: spreadsheet applications may evaluate a cell that starts with `=`, `+`, `-`, or `@` as a formula even when it is quoted. Since `respondent` and text answers are written by anonymous respondents, a value like `=HYPERLINK("http://example.com","click")` reaches the owner's spreadsheet intact. The common mitigation (OWASP's CSV injection guidance) is to prefix such cells with a single quote. Exercise 11 has you write that guard and test it.

### 7. Ownership as a query filter

Every owner-only service uses the same shape: `findFirst({ where: { id: formId, ownerId: actor.id } })`, then throw `NotFoundError` ([forms/service.ts L25-L26](../server/src/forms/service.ts#L25-L26), [L31-L32](../server/src/forms/service.ts#L31-L32), [responses/service.ts L23-L24](../server/src/responses/service.ts#L23-L24), [L50-L51](../server/src/responses/service.ts#L50-L51), [csv.ts L13-L14](../server/src/exports/csv.ts#L13-L14)). Putting the owner into the `WHERE` clause means another user's form is indistinguishable from a missing one (404, not 403), which avoids confirming that an id exists. The pattern is sound; what undermines it is that `actor.id` comes from a request header (Finding 2).

## Senior Review Findings

Each finding states evidence you can open. "Verified" means checked by reading the code and, where marked, by running extracted logic with `node --test`.

**1. Structural validation errors return 500, cross-field errors return 400.** `formSchema.parse` ([schema.ts L47](../server/src/forms/schema.ts#L47)) and the route-level `.parse` calls ([routes.ts L20](../server/src/forms/routes.ts#L20), [L29](../server/src/forms/routes.ts#L29), [L45-L46](../server/src/forms/routes.ts#L45-L46)) throw `ZodError`, which is not an `AppError`, so the shared handler returns `500 INTERNAL_SERVER_ERROR` with no detail. The cross-field checks two lines later throw `ValidationError` and return 400. *Fix:* use `safeParse` and throw `ValidationError` with `error.flatten()` in `meta`, or teach `errorHandler` to map `ZodError` to 400.

**2. Identity is a client-supplied header with a default owner.** [index.ts L12-L15](../server/src/index.ts#L12-L15). Any caller can read results, export CSV, or rewrite schemas for any owner by sending `x-user-id`, and a caller with no header *is* `form-owner-1`. `requireAuth` can never reject. Scaffold behaviour, but it is the first thing to block in review. *Fix:* real session or token verification; in development, refuse to start the header shim unless an explicit flag is set.

**3. Published forms can be edited in place with no schema version on responses.** [forms/service.ts L23-L28](../server/src/forms/service.ts#L23-L28) never looks at `status`, and `FormResponse` ([schema.prisma L39-L48](../server/prisma/schema.prisma#L39-L48)) has no column linking a response to the definition it was validated against. Results ([responses/service.ts L25](../server/src/responses/service.ts#L25)) and CSV ([csv.ts L15-L16](../server/src/exports/csv.ts#L15-L16)) read old answers through the current schema, so removed questions vanish from exports and renamed option ids drop out of counts. *Fix:* freeze the published definition (copy to a `FormVersion` row) and store `formVersionId` on each response.

**4. Responses store keys the validator never looked at.** [responses/service.ts L16](../server/src/responses/service.ts#L16) persists `input.answers` wholesale; the validator ([validate.ts L8](../server/src/responses/validate.ts#L8)) walks only the definition's questions. Unknown keys and answers to hidden questions are stored, can be filtered on ([L56](../server/src/responses/service.ts#L56)), and a non-empty hidden `followup` still counts in the text summary ([L43](../server/src/responses/service.ts#L43)). Verified with `node --test`. *Fix:* build the stored object from visible question ids only.

**5. Rating bounds are not checked against each other, and ratings need not be integers.** `min` and `max` are independent `.int()` fields ([schema.ts L31-L32](../server/src/forms/schema.ts#L31-L32)); `{min: 5, max: 1}` parses, and then no answer can ever satisfy [validate.ts L21](../server/src/responses/validate.ts#L21), so a required rating blocks every submission. The answer check is `typeof answer !== "number"` plus the range, so `3.5` is accepted. Both verified with `node --test`. *Fix:* `superRefine` for `min <= max`; `Number.isInteger(answer)` in the validator.

**6. Condition rules accept self-references, forward references, and impossible values.** [schema.ts L50-L54](../server/src/forms/schema.ts#L50-L54) only checks existence. A boolean `value` can never match (Concept 4), and a self-reference makes the question visible only once it is already answered. Verified with `node --test`. *Fix:* require the target to appear earlier in `questions`, differ from the question, and have a compatible type; reject boolean values until a boolean question type exists.

**7. No size or rate limits on the public submission path.** The only limit is the 2 MB JSON cap ([index.ts L11](../server/src/index.ts#L11)). There is no `max()` on text answers or on the number of answer keys ([routes.ts L20](../server/src/forms/routes.ts#L20)), and no throttling of `POST /public/:slug/responses`. *Fix:* per-question `maxLength`, a key-count cap, and per-IP or per-form rate limits.

**8. Publish is not a state machine.** [forms/service.ts L30-L34](../server/src/forms/service.ts#L30-L34) sets `PUBLISHED` from any state; `ARCHIVED` is never set by any code path (`grep -rn ARCHIVED server/src` prints nothing). *Fix:* an explicit transition table (`DRAFT -> PUBLISHED -> ARCHIVED`) and a 409 `ConflictError` for illegal moves; `ConflictError` already exists in the shared package.

**9. Results and export load every response into memory.** `include: { responses: true }` with no `take` ([responses/service.ts L23](../server/src/responses/service.ts#L23), [csv.ts L13](../server/src/exports/csv.ts#L13)). Fine for the seed, linear in memory for a viral form. *Fix:* aggregate in SQL (`jsonb` grouping) or a projection table for results; stream or paginate the export with an explicit `orderBy`.

**10. CSV cells are not protected against formula injection, and rows are unordered.** [csv.ts L7-L10](../server/src/exports/csv.ts#L7-L10) quotes but does not neutralize leading `=`, `+`, `-`, `@`; [L13](../server/src/exports/csv.ts#L13) has no `orderBy`. Verified with `node --test`. *Fix:* prefix risky cells with `'`; order by `submittedAt`.

**11. `PUT /:formId/schema` skips route validation and parses before authorizing.** [routes.ts L33](../server/src/forms/routes.ts#L33) passes `req.body.schema` straight through; [forms/service.ts L24-L26](../server/src/forms/service.ts#L24-L26) parses first, so a non-owner can learn whether a payload is valid before getting a 404. Minor, but the ordering habit matters in bigger systems. *Fix:* load and authorize, then parse.

**12. Slugs can start with a dash and can collide.** For a title with no ASCII letters or digits, `slugify` yields `-` plus the timestamp (e.g. `"!!!"` gives `-0` when `Date.now()` is 0); `Café Survey` loses the `é`. Two forms with the same title created in the same millisecond get the same slug and the unique constraint ([schema.prisma L28](../server/prisma/schema.prisma#L28)) turns that into a Prisma error and a 500. Verified with `node --test`. *Fix:* fall back to `form` for empty bases; append a random suffix; map `P2002` to 409.

**13. Text-question counts use truthiness.** [responses/service.ts L43](../server/src/responses/service.ts#L43) counts `answers[question.id]` when truthy; any non-empty string counts, including whitespace-only answers like `" "`, which the validator also accepts because it only rejects `""` ([validate.ts L12](../server/src/responses/validate.ts#L12)). *Fix:* trim in the validator; count `typeof answer === "string" && answer.trim() !== ""`.

**14. The UI is not wired, and the README overstated it.** No `fetch` anywhere in [App.tsx](../client/src/App.tsx); results bars are hard-coded ([L62-L63](../client/src/App.tsx#L62-L63)); the client `Question` type lacks `visibleWhen`; reordering is buttons, not drag-and-drop. *Fix:* fetch `/api/forms`, render `GET /:formId/results`, and share the server's `Question` type through a workspace package.

## Debugging Scenarios

**"Creating a form with a typo in a question type returns 500 with no message."** Start at [schema.ts L47](../server/src/forms/schema.ts#L47): `formSchema.parse` throws `ZodError`. Then open the shared `errorHandler`: non-`AppError` becomes a bare 500. Confirm by sending `"type": "email"`: the response body is `{ "error": "INTERNAL_SERVER_ERROR" }` with no `meta`. Resolution is Finding 1.

**"The follow-up question never shows, even when the respondent picks 3."** Check the stored condition value's type. `{ value: "3" }` (string) never equals a numeric rating ([conditions.ts L7](../server/src/forms/conditions.ts#L7)). Then check the answer's type: the HTML range input in a real client yields a string unless converted. Strict equality on both sides is the usual culprit.

**"A respondent submitted, then the owner changed an option id, and the dashboard count dropped."** Counts are pre-filled from **current** options ([responses/service.ts L29](../server/src/responses/service.ts#L29)), and [L32](../server/src/responses/service.ts#L32) skips answers not in that map. The responses are still in the table; the filter endpoint with the old id still finds them. Resolution is Finding 3.

**"The CSV opens in Excel and one cell shows a link nobody typed."** Look for a respondent or text answer starting with `=` and check [csv.ts L9](../server/src/exports/csv.ts#L9). Resolution is Finding 10.

**"I'm getting someone else's forms in `GET /api/forms`."** The list filters by `actor.id` ([forms/service.ts L43](../server/src/forms/service.ts#L43)), and `actor.id` is `x-user-id` or the default. A missing header in your client means you are `form-owner-1`. Check what header the client actually sends.

**"Seeding fails on a fresh database."** The repo ships no migrations; the tables must exist first (for example via `prisma db push` from the monorepo). The seed then deletes all rows in child-to-parent order ([seed.ts L6-L8](../server/prisma/seed.ts#L6-L8)), so it is destructive by design; never point it at shared data.

**"Filter by rating 3 works with `value=3` but the GIN index from the comment is never used."** Read Concept 3: `->>` comparisons cannot use a `jsonb_ops` GIN index. `EXPLAIN` would show the `formId` index or a sequential scan. Switch to `@>` with a typed JSON value, or add an expression index for a known key.

## Exercise Ladder

Work top to bottom. Scratch files go in a folder outside the repo. "Port" means copy the function from the named lines and delete the type annotations; the ports below are already type-free.

### Level 1: Read and locate

**Exercise 1: Map auth.** Goal: list which routes are public.
**Check:** `grep -n "requireAuth" server/src/forms/routes.ts` prints 8 lines: the import on line 3 and seven routes (24, 28, 32, 36, 40, 44, 50). The two routes without it are lines 15 and 19.

**Exercise 2: Find every zod parse.** Goal: list every place a `ZodError` can be thrown.
**Check:** `grep -rn "\.parse(" server/src` prints 5 lines: `routes.ts` lines 20, 29, 45, 46 and `schema.ts` line 47. Line 33 (`updateFormSchema`) reaches line 47 indirectly.

**Exercise 3: Prove `ARCHIVED` is dead.** Goal: confirm no code path archives a form.
**Check:** `grep -rn "ARCHIVED" server` prints exactly one line, `server/prisma/schema.prisma:13`.

**Exercise 4: Count owner checks.** Goal: find every ownership filter.
**Check:** `grep -rn "ownerId: actor.id" server/src` prints 7 lines: 4 in `forms/service.ts` (lines 15, 25, 31, 43), 2 in `responses/service.ts` (23, 50), 1 in `exports/csv.ts` (13). Line 15 is the create, where the actor becomes the owner.

### Level 2: Run the pure logic

Create `survey.test.mjs` with the ports below. Keep adding tests to it through Level 3.

```js
import test from "node:test";
import assert from "node:assert/strict";

// conditions.ts L3-L9
function isQuestionVisible(question, answers) {
  if (!question.visibleWhen) return true;
  const actual = answers[question.visibleWhen.questionId];
  if (question.visibleWhen.operator === "equals") return actual === question.visibleWhen.value;
  return actual !== question.visibleWhen.value;
}

// validate.ts L5-L25 (ValidationError replaced by an Error carrying .errors)
function validateAnswers(definition, answers) {
  const errors = {};
  for (const question of definition.questions) {
    if (!isQuestionVisible(question, answers)) continue;
    const answer = answers[question.id];
    if (question.required && (answer === undefined || answer === null || answer === "")) { errors[question.id] = "Required"; continue; }
    if (answer === undefined || answer === null || answer === "") continue;
    if (question.type === "text" && typeof answer !== "string") errors[question.id] = "Expected text";
    if (question.type === "choice" && !question.options.some((o) => o.id === answer)) errors[question.id] = "Expected a valid option id";
    if (question.type === "rating" && (typeof answer !== "number" || answer < question.min || answer > question.max)) errors[question.id] = "Expected a rating in range";
  }
  if (Object.keys(errors).length > 0) { const e = new Error("Response answers are invalid"); e.errors = errors; throw e; }
}

// seed.ts L19-L23
const seed = { version: 1, questions: [
  { id: "role", type: "choice", label: "r", required: true, options: [{ id: "engineer", label: "E" }, { id: "designer", label: "D" }] },
  { id: "rating", type: "rating", label: "x", required: true, min: 1, max: 5 },
  { id: "followup", type: "text", label: "f", required: false, visibleWhen: { questionId: "rating", operator: "equals", value: 3 } },
] };
```

**Exercise 5: The seed responses are valid.** Goal: both seeded answer sets ([seed.ts L30-L31](../server/prisma/seed.ts#L30-L31)) pass.
**Check:** add `test("seed", () => { validateAnswers(seed, { role: "engineer", rating: 5 }); validateAnswers(seed, { role: "designer", rating: 3, followup: "More templates" }); });` and run `node --test survey.test.mjs`: `# pass 1`.

**Exercise 6: Recompute the dashboard.** Goal: port the summary loop ([responses/service.ts L27-L44](../server/src/responses/service.ts#L27-L44)) as `summarize(definition, responses)` where `responses` is an array of `{ answers }`.
**Check:** for the two seed responses, assert `summary[0].counts` deep-equals `{ engineer: 1, designer: 1 }`, `summary[1].average === 4 && summary[1].count === 2`, and `summary[2].count === 1`.

**Exercise 7: Collect, don't stop.** Goal: confirm the validator reports every bad field.
**Check:** `validateAnswers(seed, { role: "ceo", rating: 9 })` throws, and `e.errors` deep-equals `{ role: "Expected a valid option id", rating: "Expected a rating in range" }`.

**Exercise 8: Strict equality.** Goal: show how answer type changes visibility.
**Check:** `isQuestionVisible(seed.questions[2], { rating: "3" })` is `false`; with `{ rating: 3 }` it is `true`.

### Level 3: Reproduce the findings

**Exercise 9: Reproduce Findings 4 and 5.** Goal: show what the validator lets through.
**Check:** all three of these return without throwing: `validateAnswers(seed, { role: "engineer", rating: 3.5 })`, `validateAnswers(seed, { role: "engineer", rating: 5, followup: "hidden", junk: "x" })`, and, with `const bad = { version: 1, questions: [{ id: "r", type: "rating", label: "x", required: true, min: 5, max: 1 }] }`, every call in `[1, 3, 5].forEach(v => assert.throws(() => validateAnswers(bad, { r: v })))` throws.

**Exercise 10: Port `slugify` and find its edges.** Goal: copy [forms/service.ts L7-L9](../server/src/forms/service.ts#L7-L9) with an injectable clock: `` function slugify(title, now = Date.now()) { return `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${now.toString(36)}`; } ``.
**Check:** `slugify("Product Feedback!", 0) === "product-feedback-0"`, `slugify("!!!", 0) === "-0"`, `slugify("Café Survey", 36) === "caf-survey-10"`.

**Exercise 11: Write a formula-injection guard.** Goal: port `escapeCsv` ([csv.ts L7-L10](../server/src/exports/csv.ts#L7-L10)), confirm the gap, then write `safeCell(value)` that prefixes `'` when the text starts with `=`, `+`, `-`, or `@`.
**Check:** `escapeCsv('=HYPERLINK("x")') === '"=HYPERLINK(""x"")"'` (gap reproduced); `safeCell('=1+1') === "\"'=1+1\""`; `safeCell("hello") === '"hello"'`; `safeCell(null) === '""'`.

**Exercise 12: Fix the validator.** Goal: write `validateAnswersStrict` that also rejects non-integer ratings and returns a cleaned answers object containing only visible question ids.
**Check:** `validateAnswersStrict(seed, { role: "engineer", rating: 3.5 })` throws; `validateAnswersStrict(seed, { role: "engineer", rating: 5, followup: "x", junk: 1 })` returns `{ role: "engineer", rating: 5 }`.

### Level 4: Design and refactor on paper (no source edits in this repo)

**Exercise 13: Map zod to 400.** Goal: write the replacement for [schema.ts L47](../server/src/forms/schema.ts#L47) using `safeParse`.
**Check:** your version throws `ValidationError` with `meta.issues`; `grep -n "\.parse(" server/src/forms/schema.ts` against your scratch copy prints nothing.

**Exercise 14: Add an `email` question type.** Goal: list every edit needed.
**Check:** your list names at least these locations: the union in [schema.ts L10-L35](../server/src/forms/schema.ts#L10-L35), a type check in [validate.ts L19-L21](../server/src/responses/validate.ts#L19-L21), the summary branch in [responses/service.ts L27-L44](../server/src/responses/service.ts#L27-L44) (otherwise it falls into the text-count branch at L43, which may be acceptable; say which), the client union [App.tsx L3-L6](../client/src/App.tsx#L3-L6) and renderer [L54-L56](../client/src/App.tsx#L54-L56), and the .NET twin's `QuestionType` enum if parity matters.

**Exercise 15: Design the publish state machine.** Goal: a transition table for `DRAFT`, `PUBLISHED`, `ARCHIVED`.
**Check:** your table forbids `ARCHIVED -> PUBLISHED` (or justifies allowing it), names the error class (`ConflictError`, status 409, already in [errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts)), and says whether `PUT /schema` is allowed on a `PUBLISHED` form.

**Exercise 16: Schema versioning.** Goal: a data model where responses survive schema edits.
**Check:** your model has a `FormVersion` (or equivalent) row with the frozen definition, `FormResponse.formVersionId`, and a rule for which version the results page aggregates. Compare with the .NET twin, which already stores `SchemaVersion` on each response.

## Compared With The .NET Twin

The twin ([elirc/newcodex3-23-survey-form-builder-net](https://github.com/elirc/newcodex3-23-survey-form-builder-net)) is one `Program.cs` with in-memory lists. Facts below come from reading both; nothing was run.

| Concern | This TypeScript app | .NET twin |
| --- | --- | --- |
| Storage | Prisma, Postgres `jsonb` | `List<FormDefinition>`, `List<FormResponse>` |
| Identity / ownership | Header user, owner filter in every query | None; every form visible to everyone |
| Form lookup for respondents | By slug, `status = PUBLISHED` | By id, `Published == true` |
| Question model | Discriminated union, per-type fields | One record with `Options[]` for every type; `QuestionType` enum |
| Answer value types | string, number, null | `Dictionary<string, string>`: everything is a string |
| Condition operators | `equals`, `notEquals` | `eq`, `lte`; unknown operator means hidden |
| Answer validation | Required, text type, option id, rating range; errors collected | Required only |
| Schema validation | zod + unique ids + condition targets | None |
| Schema version on response | Not stored | `SchemaVersion` stored; publish bumps `Version` |
| Results | Per-question summary from the current schema | Counts for one hard-coded question id, `q-rating` |
| CSV | Every cell quoted, quotes doubled, `submittedAt` + `respondent` columns | Quoted only when the value contains a comma; question ids only |
| Error mapping | `AppError` to status, everything else 500 | `Results.NotFound`, `Results.BadRequest(errors)` |

Two takeaways. First, the .NET twin's `SchemaVersion` field is exactly what Finding 3 asks this app to add. Second, the TS app's validator and CSV escaping are clearly stronger; port those ideas in the other direction when you work on the twin.

## Interview Prep From This Code

- **"Why a discriminated union for questions?"** Point at [schema.ts L10](../server/src/forms/schema.ts#L10) and [responses/service.ts L28](../server/src/responses/service.ts#L28): one field selects the shape, the compiler narrows on it, and unknown types fail with a single clear issue. Then name what it cannot express (`min <= max`) and how you would add it.
- **"Where would you put validation for a public form?"** On the server, against the stored definition, after evaluating visibility ([validate.ts L8-L9](../server/src/responses/validate.ts#L8-L9)). Mention Finding 4: also decide what to *store*, not only what to *accept*.
- **"JSONB or a table per question type?"** JSONB keeps forms arbitrary and writes simple; the costs are indexing (Concept 3), schema evolution (Finding 3), and analytics that have to parse JSON. A mid-level answer names a projection table for results once volume grows.
- **"Review this PR: it stores responses directly from `req.body`."** Block it: the validator is the only thing standing between anonymous input and the owner's dashboard. Cite [responses/service.ts L11](../server/src/responses/service.ts#L11).
- **"What happens if the owner edits a live form?"** Walk Trace 2 and Finding 3. A strong answer separates the editable draft from the frozen published version.
- **"How do you return validation errors?"** Contrast the 400s from `ValidationError` with the 500s from `ZodError` (Finding 1), and propose one mapping.

## Verification Notes

Refined on 2026-10-06 against the code at this commit. Line references were read from the source files. The extracted-logic claims (Findings 4, 5, 6, 10, 12 and Exercises 5 to 11) were checked by running ported copies of `isQuestionVisible`, `validateAnswers`, `escapeCsv`, and `slugify` with `node --test` on Node 22: 10 tests, all passing; reference solutions for Exercises 6, 11, and 12 were also written and pass their Checks. Grep counts in Exercises 1 to 4 were produced by running those greps. Nothing was installed; the server, client, Prisma, and Postgres were not run, so HTTP status codes above are derived from reading `errorHandler` and the throw sites, and the Postgres index behaviour in Concept 3 is general PostgreSQL knowledge rather than an `EXPLAIN` from this app.
