# 23. Survey/Form Builder

A Typeform-lite learning scaffold: owners define forms as a JSON schema of `text`, `choice`, and `rating` questions, publish them under a slug, collect public responses, and read results, a JSONB filter, and a CSV export.

## What is actually in the code

- **Dynamic form schema** validated by a zod discriminated union plus two cross-field checks (unique question ids, conditions that point at a real question): [server/src/forms/schema.ts](server/src/forms/schema.ts).
- **JSONB storage** of both `Form.schema` and `FormResponse.answers` (Prisma `Json`, which is `jsonb` on PostgreSQL): [server/prisma/schema.prisma](server/prisma/schema.prisma).
- **Conditional visibility** (`equals` / `notEquals` against one earlier answer) used by the server-side validator: [conditions.ts](server/src/forms/conditions.ts), [validate.ts](server/src/responses/validate.ts).
- **Results aggregation** in application code (choice counts, rating averages, text counts) and a parameterized `answers ->> key = value` raw query: [responses/service.ts](server/src/responses/service.ts).
- **CSV export** with quoted cells and question-id columns: [exports/csv.ts](server/src/exports/csv.ts).
- **Builder UI mock** with move-up/move-down reordering (no drag-and-drop library, no API calls, hard-coded results bars): [client/src/App.tsx](client/src/App.tsx).

## Before you run anything

This repo is a standalone copy of `apps/23-survey-form-builder` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Every server file imports `@learning/shared` (error classes, `requireAuth`, `asyncRoute`, `errorHandler`), and both `tsconfig.json` files extend `../../../tsconfig.base.json`; both only resolve inside that monorepo. There are no tests and no Prisma migrations. The server also needs PostgreSQL via `DATABASE_URL`.

Treat this repo as code to read. The guide's exercises use `grep` and small `node --test` files that copy the pure functions out of the source, so they run with plain Node and nothing installed.

## Where to go next

[docs/upskill.md](docs/upskill.md) is the full guide: request lifecycle, a trace of every endpoint with line references, concept chapters on discriminated unions, JSONB, conditional logic and CSV, 14 review findings with evidence, debugging scenarios, a 16-step exercise ladder, and a comparison with the .NET twin ([elirc/newcodex3-23-survey-form-builder-net](https://github.com/elirc/newcodex3-23-survey-form-builder-net)).
