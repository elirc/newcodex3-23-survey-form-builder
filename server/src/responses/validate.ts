import { ValidationError } from "@learning/shared";
import { isQuestionVisible } from "../forms/conditions.js";
import type { Answers, FormDefinition } from "../forms/schema.js";

export function validateAnswers(definition: FormDefinition, answers: Answers) {
  const errors: Record<string, string> = {};

  for (const question of definition.questions) {
    if (!isQuestionVisible(question, answers)) continue;

    const answer = answers[question.id];
    if (question.required && (answer === undefined || answer === null || answer === "")) {
      errors[question.id] = "Required";
      continue;
    }

    if (answer === undefined || answer === null || answer === "") continue;

    if (question.type === "text" && typeof answer !== "string") errors[question.id] = "Expected text";
    if (question.type === "choice" && !question.options.some((option) => option.id === answer)) errors[question.id] = "Expected a valid option id";
    if (question.type === "rating" && (typeof answer !== "number" || answer < question.min || answer > question.max)) errors[question.id] = "Expected a rating in range";
  }

  if (Object.keys(errors).length > 0) throw new ValidationError("Response answers are invalid", { errors });
}
