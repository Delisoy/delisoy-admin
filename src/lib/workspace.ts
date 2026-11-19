import { z } from "zod";
import { catalogProductSchema, seedCatalog } from "./catalog.ts";

export const stages = ["Confirmed", "Preparing", "Ready", "Completed"] as const;
export type Status = (typeof stages)[number] | "Cancelled" | "AwaitingVerification";
export const lineSchema = z.object({
  id: z.string(),
  productId: z.string(),
  name: z.string(),
  summary: z.string(),
  price: z.number().int().nonnegative(),
  quantity: z.number().int().min(1).max(99),
  selection: z.unknown().optional(),
});
export type Line = z.infer<typeof lineSchema>;
export const orderSchema = z.object({
  id: z.string(),
  // Customer-facing order number (e.g. A013) shown at the booth; POS drafts may not have one yet.
  queue: z.string().optional(),
  name: z.string(),
  phone: z.string(),
  source: z.enum(["Preorder", "App_Onsite", "Cashier"]),
  status: z.enum([...stages, "Cancelled", "AwaitingVerification"]),
  payment: z.enum(["Unpaid", "Paid"]),
  // Customer uploaded a payment screenshot (still waiting for staff while payment is Unpaid).
  paymentProof: z.object({ uploadedAt: z.string() }).optional(),
  // Reason given to the customer when staff rejected their last screenshot.
  paymentNote: z.string().optional(),
  method: z.enum(["QRIS", "Cash"]),
  date: z.string().datetime(),
  items: z.array(lineSchema).min(1),
  note: z.string(),
  cancellationReason: z.string().optional(),
  requestKey: z.uuid().optional(),
  costs: z.object({subtotal:z.number(),discount:z.number(),packaging:z.number(),tax:z.number(),delivery:z.number(),total:z.number()}).optional(),
});
export type Order = z.infer<typeof orderSchema>;
export const eventSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    location: z.string().trim().min(2).max(160),
    // Order fees. Unset or 0 means none: the menu price is the final price.
    packagingFee: z.number().int().min(0).max(1000000).optional(),
    taxPercent: z.number().min(0).max(100).optional(),
    date: z
      .string()
      .refine(
        (v) =>
          !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))),
        "Choose a valid event date.",
      ),
    pickup: z.string().trim().max(160),
    deadline: z
      .string()
      .refine(
        (v) =>
          !v ||
          (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) &&
            !Number.isNaN(Date.parse(v))),
        "Choose a valid deadline.",
      ),
    period: z.enum([
      "Preorder_Open",
      "Preorder_Closed",
      "Bazar_Open",
      "Closed",
    ]),
    paymentDeadline:z.string().max(300).optional(),
    qrisImage:z.string().max(850000).optional(),
    merchantName:z.string().max(80).optional(),
  })
  .refine((e) => !e.date || !e.deadline || e.deadline.slice(0, 10) <= e.date, {
    path: ["deadline"],
    message: "Preorder deadline must be on or before the event date.",
  });
export type Event = z.infer<typeof eventSchema>;
export const workspaceSchema = z.object({
  version: z.literal(1),
  orders: z.array(orderSchema),
  event: eventSchema,
  unavailable: z.array(z.string()),
  catalog: z.array(catalogProductSchema).default(seedCatalog),
  audit: z.array(
    z.object({ id: z.string(), text: z.string(), date: z.string() }),
  ),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export const money = (value: number) =>
  `Rp${new Intl.NumberFormat("id-ID").format(value)}`;
export function costs(
  items: Line[],
  snapshot?: Order['costs'],
  fees?: { packagingFee?: number; taxPercent?: number },
) {
  if(snapshot) return snapshot;
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  // Mirrors the API's pricing (src/lib/pricing.ts) for drafts that have no server total yet.
  const packaging = items.length ? fees?.packagingFee ?? 0 : 0;
  const tax = Math.round(((subtotal + packaging) * (fees?.taxPercent ?? 0)) / 100);
  return { subtotal, packaging, tax, total: subtotal + packaging + tax };
}
export function nextStatus(status: Status): Status | undefined {
  return status === "Cancelled" || status === "AwaitingVerification"
    ? undefined
    : stages[stages.indexOf(status) + 1];
}
export const statusLabel = (status: Status) =>
  ({
    AwaitingVerification: "Awaiting verification",
    Confirmed: "Received",
    Preparing: "Preparing",
    Ready: "Ready for pickup",
    Completed: "Picked up",
    Cancelled: "Cancelled",
  })[status];
export const sourceLabel = (source: Order["source"]) =>
  ({ Preorder: "Preorder", App_Onsite: "App onsite", Cashier: "Walk-in" })[
    source
  ];

export function seedWorkspace(): Workspace {
  const names = [
    "Alya Putri",
    "Daniel Wijaya",
    "Nadia Sari",
    "Kevin Tan",
    "Sarah Lim",
    "Rizky Pratama",
    "Michelle Lee",
    "Bima Aditya",
  ];
  return {
    version: 1,
    event: {
      name: "Delisoy Campus Bazaar",
      location: "Campus bazaar · Delisoy booth",
      date: "",
      pickup: "Collect during bazaar hours",
      deadline: "",
      period: "Preorder_Open",
    },
    unavailable: [],
    catalog: seedCatalog(),
    audit: [],
    orders: names.map((name, i) => ({
      id: `DL-${1048 - i}`,
      name,
      phone: "081234567890",
      source: i % 3 === 0 ? "Cashier" : i % 3 === 1 ? "Preorder" : "App_Onsite",
      status: (
        [
          "Confirmed",
          "Preparing",
          "Ready",
          "Confirmed",
          "Preparing",
          "Completed",
          "Completed",
          "Completed",
        ] as const
      )[i],
      payment: i === 0 || i === 3 ? "Unpaid" : "Paid",
      method: i % 3 === 0 ? "Cash" : "QRIS",
      date: new Date(Date.now() - (i * 13 + 4) * 60000).toISOString(),
      note: i === 1 ? "Please keep toppings separate." : "",
      items: [
        {
          id: `seed-${i}`,
          productId: i % 2 ? "jasmine-soy-tea" : "brown-sugar-pudding",
          name: i % 2 ? "Jasmine Soy Milk Tea" : "Brown Sugar Soy Pudding",
          summary:
            i % 2
              ? "Jasmine Floral Soy · Cold · 50% sweetness"
              : "Classic Pure Soy Broth · Warm · 50% sweetness",
          price: 25000,
          quantity: (i % 3) + 1,
        },
      ],
    })),
  };
}
