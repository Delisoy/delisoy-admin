import assert from "node:assert/strict";
import { catalogProductSchema, seedCatalog } from "../src/lib/catalog.ts";
import {
  costs,
  nextStatus,
  seedWorkspace,
  workspaceSchema,
} from "../src/lib/workspace.ts";
const workspace = seedWorkspace();
assert.equal(workspaceSchema.safeParse(workspace).success, true);
assert.deepEqual(costs([]), { subtotal: 0, packaging: 0, tax: 0, total: 0 });
assert.equal(costs(workspace.orders[0].items).total, 29700);
assert.equal(nextStatus("Confirmed"), "Preparing");
assert.equal(nextStatus("Ready"), "Completed");
assert.equal(nextStatus("Completed"), undefined);
assert.equal(nextStatus("Cancelled"), undefined);
assert.equal(
  workspaceSchema.safeParse({
    ...workspace,
    orders: [{ ...workspace.orders[0], items: [] }],
  }).success,
  false,
);
console.log("Workspace checks passed.");
const catalog = seedCatalog();
assert(catalog.every((p) => catalogProductSchema.safeParse(p).success));
const product = catalog[0];
assert.equal(
  catalogProductSchema.safeParse({ ...product, defaultSugar: 33 }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({ ...product, sugarLevels: [50, 50] }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({ ...product, maxToppings: 999 }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({ ...product, defaultIce: "Unknown" }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({ ...product, image: "javascript:alert(1)" })
    .success,
  false,
);
const { catalog: _oldCatalog, ...oldWorkspace } = workspace;
assert.equal(_oldCatalog.length, catalog.length);
assert.equal(
  workspaceSchema.parse(oldWorkspace).catalog.length,
  catalog.length,
);
console.log("Catalog validation and legacy storage migration passed.");
assert.equal(
  catalogProductSchema.safeParse({
    ...product,
    temperatures: ["Warm"],
    customization: { ...product.customization, temperature: "Cold" },
  }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({
    ...product,
    temperatures: ["Warm"],
    customization: { ...product.customization, temperature: "Warm" },
  }).success,
  false,
);
assert.equal(
  catalogProductSchema.safeParse({
    ...product,
    temperatures: ["Warm"],
    iceLevels: [],
    defaultIce: null,
    customization: { ...product.customization, temperature: "Warm" },
  }).success,
  true,
);
