import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import formRoutes from "./forms/routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use((req, _res, next) => {
  req.user = { id: req.header("x-user-id") ?? "form-owner-1", email: req.header("x-user-email") ?? "owner@example.com", roles: ["member"] };
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "survey-form-builder" }));
app.use("/api/forms", formRoutes);
app.use(errorHandler);

app.listen(process.env.PORT ?? 4023, () => {
  console.log("Survey form builder API listening");
});
