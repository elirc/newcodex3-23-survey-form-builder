import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.formResponse.deleteMany();
  await prisma.form.deleteMany();
  await prisma.user.deleteMany();

  const owner = await prisma.user.create({ data: { id: "form-owner-1", email: "owner@example.com", name: "Form Owner" } });
  const form = await prisma.form.create({
    data: {
      ownerId: owner.id,
      title: "Product Feedback",
      slug: "product-feedback",
      status: "PUBLISHED",
      schema: {
        version: 1,
        questions: [
          { id: "role", type: "choice", label: "What best describes you?", required: true, options: [{ id: "engineer", label: "Engineer" }, { id: "designer", label: "Designer" }] },
          { id: "rating", type: "rating", label: "How useful was the product?", required: true, min: 1, max: 5 },
          { id: "followup", type: "text", label: "What should we improve?", required: false, visibleWhen: { questionId: "rating", operator: "equals", value: 3 } }
        ]
      }
    }
  });

  await prisma.formResponse.createMany({
    data: [
      { formId: form.id, respondent: "a@example.com", answers: { role: "engineer", rating: 5 } },
      { formId: form.id, respondent: "b@example.com", answers: { role: "designer", rating: 3, followup: "More templates" } }
    ]
  });
}

main().finally(async () => prisma.$disconnect());
