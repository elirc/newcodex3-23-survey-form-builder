import { z } from "zod";
import { ValidationError } from "@learning/shared";

export const conditionSchema = z.object({
  questionId: z.string(),
  operator: z.enum(["equals", "notEquals"]),
  value: z.union([z.string(), z.number(), z.boolean()])
});

export const questionSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string(),
    type: z.literal("text"),
    label: z.string().min(1),
    required: z.boolean().default(false),
    visibleWhen: conditionSchema.optional()
  }),
  z.object({
    id: z.string(),
    type: z.literal("choice"),
    label: z.string().min(1),
    required: z.boolean().default(false),
    options: z.array(z.object({ id: z.string(), label: z.string().min(1) })).min(1),
    visibleWhen: conditionSchema.optional()
  }),
  z.object({
    id: z.string(),
    type: z.literal("rating"),
    label: z.string().min(1),
    required: z.boolean().default(false),
    min: z.number().int().default(1),
    max: z.number().int().default(5),
    visibleWhen: conditionSchema.optional()
  })
]);

export const formSchema = z.object({
  version: z.number().int().positive(),
  questions: z.array(questionSchema).min(1)
});

export type FormDefinition = z.infer<typeof formSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Answers = Record<string, string | number | null>;

export function parseFormDefinition(value: unknown): FormDefinition {
  const parsed = formSchema.parse(value);
  const ids = new Set(parsed.questions.map((question) => question.id));
  if (ids.size !== parsed.questions.length) throw new ValidationError("Question ids must be unique");
  for (const question of parsed.questions) {
    if (question.visibleWhen && !ids.has(question.visibleWhen.questionId)) {
      throw new ValidationError("Conditional logic references an unknown question", { questionId: question.visibleWhen.questionId });
    }
  }
  return parsed;
}
