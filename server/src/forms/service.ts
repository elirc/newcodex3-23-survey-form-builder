import { PrismaClient } from "@prisma/client";
import { NotFoundError, type SessionUser } from "@learning/shared";
import { parseFormDefinition, type FormDefinition } from "./schema.js";

const prisma = new PrismaClient();

function slugify(title: string): string {
  return `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Date.now().toString(36)}`;
}

export async function createForm(actor: SessionUser, input: { title: string; schema: unknown }) {
  const definition = parseFormDefinition(input.schema);
  return prisma.form.create({
    data: {
      ownerId: actor.id,
      title: input.title,
      slug: slugify(input.title),
      schema: definition
    }
  });
}

export async function updateFormSchema(actor: SessionUser, formId: string, schema: unknown) {
  const definition = parseFormDefinition(schema);
  const form = await prisma.form.findFirst({ where: { id: formId, ownerId: actor.id } });
  if (!form) throw new NotFoundError("Form");
  return prisma.form.update({ where: { id: formId }, data: { schema: definition } });
}

export async function publishForm(actor: SessionUser, formId: string) {
  const form = await prisma.form.findFirst({ where: { id: formId, ownerId: actor.id } });
  if (!form) throw new NotFoundError("Form");
  return prisma.form.update({ where: { id: formId }, data: { status: "PUBLISHED" } });
}

export async function getPublicForm(slug: string): Promise<{ id: string; title: string; slug: string; schema: FormDefinition }> {
  const form = await prisma.form.findFirst({ where: { slug, status: "PUBLISHED" } });
  if (!form) throw new NotFoundError("Published form");
  return { id: form.id, title: form.title, slug: form.slug, schema: parseFormDefinition(form.schema) };
}

export async function listOwnerForms(actor: SessionUser) {
  return prisma.form.findMany({ where: { ownerId: actor.id }, orderBy: { updatedAt: "desc" } });
}
