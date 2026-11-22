import { z } from "zod";
import { products, bowlBases, toppings } from "../data/products.ts";

const choice = z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  name: z.string().trim().min(1, 'Enter a name for each option.').max(160),
  description: z.string().max(1000),
  price: z.number().int().min(0).max(10000000),
  image: z.string().regex(/^\/(?:images\/(?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|webp)|api\/catalog-images\/[a-f0-9]{64})$/i).optional(),
  badge: z.string().optional(),
  portion: z.string().trim().max(60).optional(),
});
const unique = <T>(values: T[]) => new Set(values).size === values.length;
const choices = z.array(choice).max(100).refine((rows) => unique(rows.map(({ id }) => id)), 'Option IDs must be unique.');
export type CatalogChoice = z.infer<typeof choice>;
export const productCategories = ["Soy Drinks", "Soy Desserts", "Soy Milk", "Soy Tea", "Soy Pudding", "Tang Yuan", "Toppings"] as const;
export const tangyuanId = 'tang-yuan-soy-bowl';
export const tangyuanFillingIds: readonly string[] = ['black-sesame', 'peanut', 'red-bean'];

export function fixedTangyuanFillings(product?: CatalogProduct) {
  return product?.customization.includedFillings?.mode === 'fixed'
    ? tangyuanFillingIds.map(id => ({ id, quantity: 1 }))
    : undefined;
}

export function needsFillingReview(product: CatalogProduct | undefined, fillings?: { id: string; quantity: number }[]) {
  const fixed = fixedTangyuanFillings(product);
  return !!fixed && (fillings?.length !== fixed.length || !fixed.every(({ id }) => fillings.some(entry => entry.id === id && entry.quantity === 1)));
}

export function describeFixedFillings(product: CatalogProduct) {
  const choices = product.customization.includedFillings?.choices;
  return tangyuanFillingIds.map(id => `1 ${choices?.find(choice => choice.id === id)?.name ?? id}`).join(', ');
}
export const catalogProductSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(2).max(80),
    shortName: z.string().trim().min(2).max(60),
    description: z.string().trim().max(300),
    category: z.enum(productCategories),
    price: z.number().int().min(0).max(10000000),
    image: z
      .string()
      .refine(
        (v) =>
          /^\/images\/[\w/.-]+$/.test(v) ||
          /^\/api\/catalog-images\/[a-f0-9]{64}$/.test(v) ||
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
      bases: choices,
      toppings: choices.refine((rows) => unique(rows.map(({ name }) => name.trim().toLowerCase())), 'Add-on names must be unique.'),
      broths: choices.optional(),
      defaultBrothId: z.string().optional(),
      includedFillings: z.object({ label: z.string().trim().min(1).max(80), requiredTotal: z.number().int().min(1).max(20), choices: choices.refine((rows) => rows.length >= 1 && rows.length <= 20, 'Add between 1 and 20 fillings.'), mode: z.enum(['custom', 'fixed']).optional() }).optional(),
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
    const { broths, defaultBrothId, includedFillings } = p.customization;
    if (defaultBrothId && !broths?.some(({ id }) => id === defaultBrothId)) fail('customization', 'Choose an allowed default broth.');
    if ([...(broths ?? []), ...(includedFillings?.choices ?? [])].some(({ price }) => price !== 0)) fail('customization', 'Included options must be free.');
    if (p.id === tangyuanId) {
      if (includedFillings?.requiredTotal !== 3) fail('customization', 'Tangyuan Bowl must include exactly 3 pieces.');
      else if (!tangyuanFillingIds.every(id => includedFillings.choices.some(choice => choice.id === id))) fail('customization', 'Keep Black Sesame, Peanut, and Red Bean for the fixed Tangyuan mix.');
    } else if (includedFillings?.mode === 'fixed') fail('customization', 'The fixed mix is only available for Tangyuan Bowl.');
  });
export type CatalogProduct = z.infer<typeof catalogProductSchema>;
export function newProduct(): CatalogProduct {
  return { id: crypto.randomUUID(), name: '', shortName: '', description: '', category: 'Soy Drinks', price: 0, imageAlt: '', active: false, sugarLevels: [], defaultSugar: null, iceLevels: [], defaultIce: null, maxToppings: 0, customization: { bases: [], toppings: [] } };
}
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
      ...(p.id === tangyuanId && { includedFillings: {
        label: 'Choose Tangyuan Fillings', requiredTotal: 3, mode: 'fixed' as const,
        choices: [['black-sesame', 'Black Sesame'], ['peanut', 'Peanut'], ['red-bean', 'Red Bean']].map(([id, name]) => ({ id, name, description: '', price: 0 })),
      } }),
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
