import type { Answers, Question } from "./schema.js";

export function isQuestionVisible(question: Question, answers: Answers): boolean {
  if (!question.visibleWhen) return true;

  const actual = answers[question.visibleWhen.questionId];
  if (question.visibleWhen.operator === "equals") return actual === question.visibleWhen.value;
  return actual !== question.visibleWhen.value;
}

export function visibleQuestions(questions: Question[], answers: Answers): Question[] {
  return questions.filter((question) => isQuestionVisible(question, answers));
}
