import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { createForm, getPublicForm, listOwnerForms, publishForm, updateFormSchema } from "./service.js";
import { exportResponsesCsv } from "../exports/csv.js";
import { getResults, queryResponsesByAnswer, submitResponse } from "../responses/service.js";

const router = Router();

const formInput = z.object({
  title: z.string().min(1),
  schema: z.unknown()
});

router.get("/public/:slug", asyncRoute(async (req, res) => {
  res.json({ form: await getPublicForm(req.params.slug) });
}));

router.post("/public/:slug/responses", asyncRoute(async (req, res) => {
  const input = z.object({ answers: z.record(z.union([z.string(), z.number(), z.null()])), respondent: z.string().optional() }).parse(req.body);
  res.status(201).json({ response: await submitResponse({ slug: req.params.slug, ...input }) });
}));

router.get("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ forms: await listOwnerForms(req.user!) });
}));

router.post("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.status(201).json({ form: await createForm(req.user!, formInput.parse(req.body)) });
}));

router.put("/:formId/schema", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ form: await updateFormSchema(req.user!, req.params.formId, req.body.schema) });
}));

router.post("/:formId/publish", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ form: await publishForm(req.user!, req.params.formId) });
}));

router.get("/:formId/results", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json(await getResults(req.user!, req.params.formId));
}));

router.get("/:formId/results/filter", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const questionId = z.string().parse(req.query.questionId);
  const value = z.string().parse(req.query.value);
  res.json({ responses: await queryResponsesByAnswer(req.user!, req.params.formId, questionId, value) });
}));

router.get("/:formId/export.csv", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const csv = await exportResponsesCsv(req.user!, req.params.formId);
  res.header("content-type", "text/csv").send(csv);
}));

export default router;
