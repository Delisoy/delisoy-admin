"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  catalogProductSchema,
  iceOptions,
  type CatalogProduct,
} from "@/lib/catalog";
import { toppings, products } from "@/data/products";
import { money } from "@/lib/workspace";
import { OptionChips } from "./option-chips";

const input =
  "mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base font-normal transition-colors duration-fast focus:outline-2 focus:outline-ring disabled:bg-soft disabled:text-muted";
const button =
  "min-h-11 rounded-full border border-border bg-surface px-5 text-sm font-semibold transition-colors duration-fast motion-reduce:transition-none hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40";
const toppingOptions = [
  ...new Map(
    [...toppings, ...products.flatMap((p) => p.customization.toppings)].map(
      (t) => [t.id, t],
    ),
  ).values(),
];
const temperatures = (p: CatalogProduct) =>
  p.temperatures ??
  (p.customization.temperature ? (["Cold", "Warm"] as const) : []);

export function ProductEditor({
  product,
  onSave,
  onClose,
}: {
  product: CatalogProduct;
  onSave: (product: CatalogProduct) => void | Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(product);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [search, setSearch] = useState("");
  const [priceFocused, setPriceFocused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const parsed = catalogProductSchema.safeParse(draft);
  const issues = parsed.success ? [] : parsed.error.issues;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function change(patch: Partial<CatalogProduct>) {
    setDraft((p) => ({ ...p, ...patch }));
    setDirty(true);
    setError("");
  }
  function field(
    label: string,
    key: string,
    content: ReactNode,
    hint?: string,
  ) {
    const message = issues.find((i) => i.path[0] === key)?.message;
    return (
      <div>
        <label
          className="block text-sm font-semibold"
          htmlFor={`product-${key}`}
        >
          {label}
        </label>
        {content}
        {hint && (
          <p id={`hint-${key}`} className="mt-2 text-xs text-muted">
            {hint}
          </p>
        )}
        {message && (
          <p id={`error-${key}`} className="mt-2 text-xs text-error">
            {message}
          </p>
        )}
      </div>
    );
  }
  function attrs(key: string) {
    return {
      id: `product-${key}`,
      "aria-invalid": issues.some((i) => i.path[0] === key),
      "aria-describedby": `hint-${key} error-${key}`,
    };
  }
  function setSugars(levels: number[]) {
    const defaultSugar = levels.includes(draft.defaultSugar as number)
      ? draft.defaultSugar
      : (levels[0] ?? null);
    if (defaultSugar !== draft.defaultSugar)
      setFeedback(
        defaultSugar === null
          ? "Sugar customization disabled."
          : `Default sugar updated to ${defaultSugar}%.`,
      );
    change({ sugarLevels: levels, defaultSugar });
  }
  function setIce(levels: CatalogProduct["iceLevels"]) {
    const defaultIce = levels.includes(
      draft.defaultIce as (typeof levels)[number],
    )
      ? draft.defaultIce
      : (levels[0] ?? null);
    if (defaultIce !== draft.defaultIce)
      setFeedback(
        defaultIce
          ? `Default ice updated to ${defaultIce}.`
          : "Ice customization disabled.",
      );
    change({ iceLevels: levels, defaultIce });
  }
  function setTemperatures(levels: ("Cold" | "Warm")[]) {
    const temperature = levels.includes(
      draft.customization.temperature as "Cold" | "Warm",
    )
      ? draft.customization.temperature
      : levels[0];
    change({
      temperatures: levels,
      customization: { ...draft.customization, temperature },
      ...(!levels.includes("Cold") ? { iceLevels: [], defaultIce: null } : {}),
    });
    setFeedback(
      !levels.includes("Cold")
        ? "Ice options cleared because Cold is not allowed."
        : "Temperature options updated.",
    );
  }
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 600 * 1024
    ) {
      setError("Choose PNG, JPEG, or WebP up to 600 KB.");
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read image."));
        reader.readAsDataURL(file);
      });
      const image = new window.Image();
      image.src = data;
      await image.decode();
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096)
        throw new Error("Image dimensions must not exceed 4096 × 4096.");
      change({ image: data, imageAlt: draft.imageAlt || draft.name });
      setFeedback("Image ready. Save changes to keep it.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read image.");
    } finally {
      setBusy(false);
    }
  }
  const allToppings = [
    ...new Map(
      [...toppingOptions, ...draft.customization.toppings].map((t) => [
        t.id,
        t,
      ]),
    ).values(),
  ];
  return (
    <form
      ref={form}
      className="space-y-7"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!parsed.success) {
          setError("Check highlighted fields.");
          return;
        }
        try {
          setBusy(true);
          await onSave(parsed.data);
        } catch (error) {
          setError(error instanceof Error?error.message:'Could not save. Your draft has been kept.');
        } finally {setBusy(false);}
      }}
    >
      <p className="rounded-xl bg-soft p-3 text-xs leading-relaxed text-muted">
        Changes update the shared customer menu. Existing orders keep their original prices.
      </p>
      <fieldset className="space-y-4">
        <legend className="mb-4 font-editorial text-2xl">
          Product details
        </legend>
        {field(
          "Product name",
          "name",
          <input
            {...attrs("name")}
            required
            minLength={2}
            maxLength={80}
            placeholder="e.g. Jasmine Soy Milk Tea"
            className={input}
            value={draft.name}
            onChange={(e) =>
              change({
                name: e.target.value,
                ...(draft.shortName === draft.name
                  ? { shortName: e.target.value.slice(0, 60) }
                  : {}),
              })
            }
          />,
          `${draft.name.length}/80 characters`,
        )}
        {field(
          "Short name",
          "shortName",
          <input
            {...attrs("shortName")}
            required
            minLength={2}
            maxLength={60}
            className={input}
            value={draft.shortName}
            onChange={(e) => change({ shortName: e.target.value })}
          />,
          "Compact name shown on POS product cards.",
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {field(
            "Category",
            "category",
            <select
              {...attrs("category")}
              className={input}
              value={draft.category}
              onChange={(e) =>
                change({
                  category: e.target.value as CatalogProduct["category"],
                })
              }
            >
              {[
                "Soy Milk",
                "Soy Tea",
                "Soy Pudding",
                "Tang Yuan",
                "Toppings",
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>,
          )}
          {field(
            "Base price",
            "price",
            <div className="relative">
              <span className="absolute left-3 top-5 text-sm text-muted">
                Rp
              </span>
              <input
                {...attrs("price")}
                required
                inputMode="numeric"
                pattern="[0-9.]+"
                className={`${input} pl-10`}
                value={
                  priceFocused
                    ? String(draft.price)
                    : draft.price.toLocaleString("id-ID")
                }
                onFocus={() => setPriceFocused(true)}
                onBlur={() => setPriceFocused(false)}
                onChange={(e) => {
                  if (/^[\d.]*$/.test(e.target.value))
                    change({
                      price: Number(e.target.value.replaceAll(".", "")),
                    });
                }}
              />
            </div>,
            "Before toppings and other extras.",
          )}
        </div>
        {field(
          "Description (optional)",
          "description",
          <textarea
            {...attrs("description")}
            maxLength={300}
            rows={3}
            className={`${input} py-3`}
            value={draft.description}
            onChange={(e) => change({ description: e.target.value })}
          />,
          `${draft.description.length}/300 characters`,
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={draft.active}
            onChange={(e) => change({ active: e.target.checked })}
          />
          Visible in POS catalog
        </label>
        <p className="text-xs text-muted">
          Hide discontinued products here. Use Available / Sold out on the
          product list to pause ordering temporarily.
        </p>
      </fieldset>
      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Product image</legend>
        <div className="rounded-2xl border border-dashed border-border bg-soft p-4">
          {draft.image ? (
            <Image
              src={draft.image}
              alt={draft.imageAlt || draft.name}
              width={480}
              height={200}
              unoptimized={draft.image.startsWith("data:")}
              className="mb-4 h-40 w-full object-contain"
            />
          ) : (
            <p className="py-8 text-center text-sm text-muted">
              Add a clear photo of your product.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => fileInput.current?.click()}
            >
              {busy
                ? "Reading image…"
                : draft.image
                  ? "Replace image"
                  : "Choose image"}
            </button>
            {draft.image && (
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() => change({ image: undefined })}
              >
                Remove image
              </button>
            )}
          </div>
        </div>
        <input
          ref={fileInput}
          aria-label="Upload image"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <p className="text-xs text-muted">
          PNG, JPEG, WebP · up to 600 KB · 4096 × 4096 maximum. Saved in this
          browser only.
        </p>
        {field(
          "Image description (alt text)",
          "imageAlt",
          <input
            {...attrs("imageAlt")}
            maxLength={160}
            className={input}
            value={draft.imageAlt}
            placeholder="e.g. A glass of iced jasmine soy milk tea"
            onChange={(e) => change({ imageAlt: e.target.value })}
          />,
          "Describe the product photo for screen readers.",
        )}
      </fieldset>
      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Sugar levels</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={!!draft.sugarLevels.length}
            onChange={(e) =>
              setSugars(e.target.checked ? [0, 25, 50, 75, 100] : [])
            }
          />
          Enable sugar customization
        </label>
        {!!draft.sugarLevels.length && (
          <>
            <OptionChips
              label="Allowed sugar levels"
              options={[
                ...new Set([0, 25, 50, 75, 100, ...product.sugarLevels]),
              ].sort((a, b) => a - b)}
              selected={draft.sugarLevels}
              multiple
              onSelect={(level) =>
                setSugars(
                  draft.sugarLevels.includes(level)
                    ? draft.sugarLevels.filter((l) => l !== level)
                    : [...draft.sugarLevels, level].sort((a, b) => a - b),
                )
              }
            />
            {field(
              "Default sugar level",
              "defaultSugar",
              <select
                {...attrs("defaultSugar")}
                className={input}
                value={draft.defaultSugar ?? ""}
                onChange={(e) =>
                  change({ defaultSugar: Number(e.target.value) })
                }
              >
                {draft.sugarLevels.map((s) => (
                  <option key={s} value={s}>
                    {s}%
                  </option>
                ))}
              </select>,
              "Preselected when adding this product to a bag.",
            )}
          </>
        )}
      </fieldset>
      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Temperature & ice</legend>
        <OptionChips
          label="Allowed temperatures"
          options={["Cold", "Warm"] as const}
          selected={temperatures(draft)}
          multiple
          onSelect={(level) =>
            setTemperatures(
              temperatures(draft).includes(level)
                ? temperatures(draft).filter((l) => l !== level)
                : [...temperatures(draft), level],
            )
          }
        />
        {!!temperatures(draft).length &&
          field(
            "Default temperature",
            "temperatures",
            <select
              {...attrs("temperatures")}
              className={input}
              value={draft.customization.temperature}
              onChange={(e) =>
                change({
                  customization: {
                    ...draft.customization,
                    temperature: e.target.value as "Cold" | "Warm",
                  },
                })
              }
            >
              {temperatures(draft).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>,
          )}
        {temperatures(draft).includes("Cold") ? (
          <>
            <OptionChips
              label="Allowed ice levels"
              options={iceOptions}
              selected={draft.iceLevels}
              multiple
              onSelect={(level) =>
                setIce(
                  draft.iceLevels.includes(level)
                    ? draft.iceLevels.filter((l) => l !== level)
                    : [...draft.iceLevels, level],
                )
              }
            />
            {!!draft.iceLevels.length &&
              field(
                "Default ice level",
                "defaultIce",
                <select
                  {...attrs("defaultIce")}
                  className={input}
                  value={draft.defaultIce ?? ""}
                  onChange={(e) => change({ defaultIce: e.target.value })}
                >
                  {draft.iceLevels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>,
              )}
            <p className="text-xs text-muted">
              Ice is offered only when Cold is selected in POS.
            </p>
          </>
        ) : (
          <p className="rounded-xl bg-soft p-3 text-xs text-muted">
            Enable Cold to configure ice. No ice choice is added to Warm orders.
          </p>
        )}
      </fieldset>
      {!!draft.customization.bases.length &&
        field(
          "Default base",
          "customization",
          <select
            {...attrs("customization")}
            className={input}
            value={draft.customization.defaultBase}
            onChange={(e) =>
              change({
                customization: {
                  ...draft.customization,
                  defaultBase: e.target.value,
                },
              })
            }
          >
            {draft.customization.bases.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {money(b.price)}
              </option>
            ))}
          </select>,
        )}
      <fieldset className="space-y-3 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Allowed toppings</legend>
        <label className="block text-sm font-semibold">
          Find a topping
          <input
            type="search"
            className={input}
            value={search}
            placeholder="Search topping name"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <p className="text-xs text-muted">
          {draft.customization.toppings.length} selected · additional prices
          shown below
        </p>
        <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
          {allToppings
            .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
            .map((t) => (
              <label
                key={t.id}
                className="flex min-h-14 items-center gap-3 border-b border-border p-3 text-sm last:border-0"
              >
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary"
                  checked={draft.customization.toppings.some(
                    (c) => c.id === t.id,
                  )}
                  onChange={(e) => {
                    const choices = e.target.checked
                      ? [...draft.customization.toppings, t]
                      : draft.customization.toppings.filter(
                          (c) => c.id !== t.id,
                        );
                    change({
                      customization: {
                        ...draft.customization,
                        toppings: choices,
                      },
                      maxToppings: Math.min(draft.maxToppings, choices.length),
                    });
                  }}
                />
                {t.image && (
                  <Image
                    src={t.image}
                    alt=""
                    width={36}
                    height={36}
                    className="size-9 rounded-lg object-cover"
                  />
                )}
                <span className="flex-1">{t.name}</span>
                <span className="text-xs text-muted">+{money(t.price)}</span>
              </label>
            ))}
          {!allToppings.some((t) =>
            t.name.toLowerCase().includes(search.toLowerCase()),
          ) && (
            <p className="p-4 text-sm text-muted">
              No matching toppings. Try another name.
            </p>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold">Maximum toppings per item</p>
          <div className="mt-2 inline-flex items-center rounded-full border border-border">
            <button
              type="button"
              className={`${button} border-0`}
              aria-label="Decrease maximum toppings"
              disabled={draft.maxToppings === 0}
              onClick={() => change({ maxToppings: draft.maxToppings - 1 })}
            >
              −
            </button>
            <output
              aria-label="Maximum toppings"
              className="min-w-10 text-center tabular-nums"
            >
              {draft.maxToppings}
            </output>
            <button
              type="button"
              className={`${button} border-0`}
              aria-label="Increase maximum toppings"
              disabled={
                draft.maxToppings >= draft.customization.toppings.length
              }
              onClick={() => change({ maxToppings: draft.maxToppings + 1 })}
            >
              +
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Up to {draft.customization.toppings.length} allowed toppings. Set 0
            to disable topping selection.
          </p>
        </div>
      </fieldset>
      <section className="rounded-xl bg-soft p-4 text-xs leading-relaxed">
        <h3 className="mb-2 font-semibold">POS preview · defaults</h3>
        {draft.name} · {money(draft.price)}
        <p>
          {draft.defaultSugar === null
            ? "No sugar choice"
            : `${draft.defaultSugar}% sugar`}{" "}
          · {draft.customization.temperature ?? "No temperature choice"}
          {draft.customization.temperature === "Cold" && draft.defaultIce
            ? ` · ${draft.defaultIce}`
            : ""}
        </p>
        <p>
          {draft.customization.toppings.length} toppings allowed · choose up to{" "}
          {draft.maxToppings}
        </p>
      </section>
      <p role="status" className="text-xs text-primary">
        {feedback}
      </p>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <div className="sticky -bottom-6 -mx-6 flex flex-wrap items-center gap-3 border-t border-border bg-surface px-6 py-4">
        <button
          type="submit"
          disabled={busy || !dirty || !parsed.success}
          className="min-h-11 rounded-full bg-primary px-6 text-sm font-semibold text-surface disabled:opacity-40"
        >
          Save changes
        </button>
        <button
          type="button"
          className={button}
          onClick={() => {
            if (!dirty || window.confirm("Discard unsaved product changes?"))
              onClose();
          }}
        >
          Cancel
        </button>
        <span className="text-xs text-muted">
          {!dirty
            ? "No unsaved changes"
            : parsed.success
              ? "Unsaved changes"
              : "Check highlighted fields"}
        </span>
      </div>
    </form>
  );
}
