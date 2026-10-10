import { z } from "zod";
import { products, bowlBases, toppings } from "../data/products.ts";

const choice = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  price: z.number().int().nonnegative(),
  image: z.string().optional(),
  badge: z.string().optional(),
});
const unique = <T>(values: T[]) => new Set(values).size === values.length;
export const catalogProductSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(2).max(80),
    shortName: z.string().trim().min(2).max(60),
    description: z.string().trim().max(300),
    category: z.enum([
      "Soy Milk",
      "Soy Tea",
      "Soy Pudding",
      "Tang Yuan",
      "Toppings",
    ]),
    price: z.number().int().min(0).max(10000000),
    image: z
      .string()
      .refine(
        (v) =>
          /^\/images\/[\w/.-]+$/.test(v) ||
          /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
        "Use an uploaded PNG, JPEG, or WebP image.",
      )
      .optional(),
    imageAlt: z.string().trim().max(160).default(""),
    active: z.boolean().default(true),
    sugarLevels: z
      .array(z.number().int().min(0).max(100))
      .refine(unique, "Sugar levels must be unique."),
    defaultSugar: z.number().nullable(),
    temperatures: z
      .array(z.enum(["Cold", "Warm"]))
      .refine(unique)
      .optional(),
    iceLevels: z
      .array(z.enum(["No ice", "Less ice", "Regular ice", "Extra ice"]))
      .refine(unique),
    defaultIce: z.string().nullable(),
    maxToppings: z.number().int().nonnegative(),
    customization: z.object({
      temperature: z.enum(["Cold", "Warm"]).optional(),
      defaultBase: z.string().optional(),
      bases: z.array(choice),
      toppings: z.array(choice),
    }),
  })
  .superRefine((p, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (
      p.sugarLevels.length
        ? !p.sugarLevels.includes(p.defaultSugar as number)
        : p.defaultSugar !== null
    )
      fail("defaultSugar", "Default sugar must be an allowed level.");
    if (
      p.iceLevels.length
        ? !p.iceLevels.includes(p.defaultIce as (typeof p.iceLevels)[number])
        : p.defaultIce !== null
    )
      fail("defaultIce", "Default ice must be an allowed level.");
    if (p.iceLevels.length && !p.customization.temperature)
      fail("iceLevels", "Enable temperature before ice options.");
    if (p.temperatures) {
      if (
        p.temperatures.length
          ? !p.temperatures.includes(
              p.customization.temperature as "Cold" | "Warm",
            )
          : p.customization.temperature !== undefined
      )
        fail("temperatures", "Default temperature must be an allowed option.");
      if (p.iceLevels.length && !p.temperatures.includes("Cold"))
        fail("iceLevels", "Ice requires Cold temperature.");
    }
    if (p.maxToppings > p.customization.toppings.length)
      fail("maxToppings", "Maximum cannot exceed available toppings.");
    if (
      p.customization.bases.length &&
      !p.customization.bases.some((b) => b.id === p.customization.defaultBase)
    )
      fail("customization", "Choose an available default base.");
  });
export type CatalogProduct = z.infer<typeof catalogProductSchema>;
export const iceOptions = [
  "No ice",
  "Less ice",
  "Regular ice",
  "Extra ice",
] as const;
export function seedCatalog(): CatalogProduct[] {
  return [
    ...products,
    {
      id: "custom-bowl",
      name: "Build Your Bowl",
      shortName: "Build Your Bowl",
      description: "A bowl made your way",
      category: "Soy Pudding" as const,
      price: 25000,
      image: "/images/products/soy-pudding.png",
      customization: {
        temperature: "Warm" as const,
        defaultBase: "pudding",
        bases: bowlBases,
        toppings,
      },
    },
  ].map((p) => ({
    ...p,
    customization: {
      ...p.customization,
      defaultBase: p.customization.bases.length
        ? (p.customization.defaultBase ?? p.customization.bases[0].id)
        : undefined,
    },
    imageAlt: p.name,
    active: true,
    sugarLevels: p.customization.temperature ? [0, 25, 50, 75, 100] : [],
    defaultSugar: p.customization.temperature ? 50 : null,
    iceLevels:
      p.customization.temperature === "Cold"
        ? ["No ice", "Less ice", "Regular ice"]
        : [],
    defaultIce: p.customization.temperature === "Cold" ? "Regular ice" : null,
    maxToppings: p.id === "custom-bowl" ? 4 : p.customization.toppings.length,
  }));
}
