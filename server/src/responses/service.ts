import { PrismaClient } from "@prisma/client";
import { NotFoundError, type SessionUser } from "@learning/shared";
import { getPublicForm } from "../forms/service.js";
import { parseFormDefinition, type Answers } from "../forms/schema.js";
import { validateAnswers } from "./validate.js";

const prisma = new PrismaClient();

export async function submitResponse(input: { slug: string; answers: Answers; respondent?: string }) {
  const form = await getPublicForm(input.slug);
  validateAnswers(form.schema, input.answers);

  return prisma.formResponse.create({
    data: {
      formId: form.id,
      answers: input.answers,
      respondent: input.respondent
    }
  });
}

export async function getResults(actor: SessionUser, formId: string) {
  const form = await prisma.form.findFirst({ where: { id: formId, ownerId: actor.id }, include: { responses: true } });
  if (!form) throw new NotFoundError("Form");
  const definition = parseFormDefinition(form.schema);

  const summary = definition.questions.map((question) => {
    if (question.type === "choice") {
      const counts = Object.fromEntries(question.options.map((option) => [option.id, 0]));
      for (const response of form.responses) {
        const answer = (response.answers as Answers)[question.id];
        if (typeof answer === "string" && answer in counts) counts[answer] += 1;
      }
      return { questionId: question.id, type: question.type, counts };
    }

    if (question.type === "rating") {
      const values = form.responses.map((response) => (response.answers as Answers)[question.id]).filter((value): value is number => typeof value === "number");
      const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
      return { questionId: question.id, type: question.type, average, count: values.length };
    }

    return { questionId: question.id, type: question.type, count: form.responses.filter((response) => (response.answers as Answers)[question.id]).length };
  });

  return { responseCount: form.responses.length, summary };
}

export async function queryResponsesByAnswer(actor: SessionUser, formId: string, questionId: string, value: string) {
  const form = await prisma.form.findFirst({ where: { id: formId, ownerId: actor.id } });
  if (!form) throw new NotFoundError("Form");

  return prisma.$queryRaw<Array<{ id: string; answers: unknown }>>`
    SELECT id, answers FROM "FormResponse"
    WHERE "formId" = ${formId}
      AND answers ->> ${questionId} = ${value}
    ORDER BY "submittedAt" DESC
    LIMIT 100
  `;
}
