import { PrismaClient } from "@prisma/client";
import { NotFoundError, type SessionUser } from "@learning/shared";
import { parseFormDefinition, type Answers } from "../forms/schema.js";

const prisma = new PrismaClient();

function escapeCsv(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function exportResponsesCsv(actor: SessionUser, formId: string): Promise<string> {
  const form = await prisma.form.findFirst({ where: { id: formId, ownerId: actor.id }, include: { responses: true } });
  if (!form) throw new NotFoundError("Form");
  const definition = parseFormDefinition(form.schema);
  const headers = ["submittedAt", "respondent", ...definition.questions.map((question) => question.id)];
  const lines = [headers.map(escapeCsv).join(",")];

  for (const response of form.responses) {
    const answers = response.answers as Answers;
    lines.push([
      response.submittedAt.toISOString(),
      response.respondent ?? "",
      ...definition.questions.map((question) => answers[question.id] ?? "")
    ].map(escapeCsv).join(","));
  }

  return lines.join("\n");
}
