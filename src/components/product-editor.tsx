"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  catalogProductSchema,
  iceOptions,
  productCategories,
  type CatalogChoice,
  type CatalogProduct,
} from "@/lib/catalog";
import { money } from "@/lib/workspace";
import { OptionChips } from "./option-chips";
import { CatalogImageField, uploadCatalogImage } from './catalog-image-field';

const input =
  "mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base font-normal transition-colors duration-fast focus:outline-2 focus:outline-ring disabled:bg-soft disabled:text-muted";
const button =
  "min-h-11 rounded-full border border-border bg-surface px-5 text-sm font-semibold transition-colors duration-fast motion-reduce:transition-none hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40";
const optionLimit = { broth: 20, filling: 20, addon: 100 };
const blankChoice = (): CatalogChoice => ({ id: crypto.randomUUID(), name: '', description: '', price: 0 });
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
  const [priceFocused, setPriceFocused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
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
  async function upload(file: File, apply: (src: string) => void) {
    setError("");
    setBusy(true);
    try {
      apply(await uploadCatalogImage(file));
      setFeedback("Image uploaded. Save changes to publish it.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read image.");
    } finally {
      setBusy(false);
    }
  }
  const { broths = [], includedFillings, toppings } = draft.customization;
  const fixedTangyuan = draft.id === 'tang-yuan-soy-bowl' && draft.category === 'Soy Desserts';
  function updateOptions(kind: keyof typeof optionLimit, update: (rows: CatalogChoice[]) => CatalogChoice[]) {
    setDirty(true);
    setError('');
    setDraft((current) => {
      const c = current.customization;
      if (kind === 'broth') {
        const next = update(c.broths ?? []);
        return { ...current, customization: { ...c, broths: next, defaultBrothId: next.some(({ id }) => id === c.defaultBrothId) ? c.defaultBrothId : undefined } };
      }
      if (kind === 'filling' && c.includedFillings) return { ...current, customization: { ...c, includedFillings: { ...c.includedFillings, choices: update(c.includedFillings.choices) } } };
      if (kind !== 'addon') return current;
      const next = update(c.toppings);
      return { ...current, maxToppings: current.maxToppings === c.toppings.length ? next.length : Math.min(current.maxToppings, next.length), customization: { ...c, toppings: next } };
    });
  }
  function optionRows(kind: keyof typeof optionLimit, rows: CatalogChoice[]) {
    const label = kind === 'addon' ? 'add-on' : kind;
    return <div className="space-y-3">
      {!rows.length && <p className="text-sm text-muted">No {label} options yet.</p>}
      {rows.map((option, index) => {
        const patch = (value: Partial<CatalogChoice>) => updateOptions(kind, (list) => list.map((row) => row.id === option.id ? { ...row, ...value } : row));
        return <details key={option.id} className="rounded-lg border border-border bg-surface p-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">{option.name || `New ${label} ${index + 1}`}{kind === 'addon' && option.name ? ` · +${money(option.price)}` : ''}</summary>
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            <label className="text-sm font-semibold">Option name<input className={input} maxLength={160} value={option.name} onChange={(e) => patch({ name: e.target.value })} /></label>
            {kind === 'addon' && <>
              <label className="text-sm font-semibold">Additional price (Rp)<input className={input} type="number" inputMode="numeric" min={0} max={10000000} value={option.price} onChange={(e) => patch({ price: Number(e.target.value) })} /></label>
              <label className="text-sm font-semibold">Portion label<input className={input} maxLength={60} placeholder="e.g. 1 pc" value={option.portion ?? ''} onChange={(e) => patch({ portion: e.target.value || undefined })} /></label>
            </>}
            <label className="text-sm font-semibold">Option description<input className={input} maxLength={1000} value={option.description} onChange={(e) => patch({ description: e.target.value })} /></label>
            <div className="sm:col-span-2"><CatalogImageField image={option.image} kind={kind} busy={busy} onChange={(image) => patch({ image })} onUpload={(file) => upload(file, (image) => patch({ image }))} /></div>
          </div>
          <button type="button" className={`${button} mt-3 cursor-pointer`} aria-label={`Remove ${option.name || label}`} onClick={() => updateOptions(kind, (list) => list.filter(({ id }) => id !== option.id))}>Remove {label}</button>
        </details>;
      })}
      <button type="button" className={`${button} cursor-pointer disabled:cursor-not-allowed`} disabled={rows.length >= optionLimit[kind]} onClick={() => updateOptions(kind, (list) => [...list, blankChoice()])}>Add {label}</button>
    </div>;
  }
  return (
    <form
      ref={form}
      className="space-y-7"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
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
              {productCategories.filter((category, index) => index < 2 || category === draft.category).map((c) => (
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
          Visible on the customer menu and POS
        </label>
        <p className="text-xs text-muted">
          Hide discontinued products here. Use Available / Sold out on the
          product list to pause ordering temporarily.
        </p>
      </fieldset>
      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Product image</legend>
        <CatalogImageField image={draft.image} alt={draft.imageAlt || draft.name} kind="product" busy={busy}
          onChange={(image) => change({ image })} onUpload={(file) => upload(file, (image) => change({ image, imageAlt: draft.imageAlt || draft.name }))} />
        <p className="text-xs text-muted">
          PNG, JPEG, or WebP, up to 600 KB and 4096 × 4096. Changes appear on the menu after saving.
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
        <legend className="font-editorial text-2xl">Broth</legend>
        <p className="text-xs text-muted">When options are listed, customers choose one broth at no extra charge.</p>
        {optionRows('broth', broths)}
        {!!broths.length && <label className="block text-sm font-semibold">Default broth
          <select className={input} value={draft.customization.defaultBrothId ?? ''} onChange={(e) => change({ customization: { ...draft.customization, defaultBrothId: e.target.value || undefined } })}>
            <option value="">No default (customer chooses)</option>
            {broths.map(({ id, name }) => <option key={id} value={id}>{name || 'Unnamed broth'}</option>)}
          </select>
        </label>}
      </fieldset>
      <fieldset className="space-y-3 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Included fillings</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-primary" checked={!!includedFillings} disabled={fixedTangyuan}
            onChange={(e) => change({ customization: { ...draft.customization, includedFillings: e.target.checked ? { label: 'Choose fillings', requiredTotal: 3, choices: [] } : undefined } })} />
          Require a filling selection
        </label>
        {includedFillings && <>
          <p className="text-xs text-muted">Fillings can be mixed or repeated. Paid add-ons never count toward this total.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold">Group label<input className={input} maxLength={80} value={includedFillings.label} onChange={(e) => change({ customization: { ...draft.customization, includedFillings: { ...includedFillings, label: e.target.value } } })} /></label>
            <label className="text-sm font-semibold">Required total<input className={input} type="number" min={1} max={20} inputMode="numeric" readOnly={fixedTangyuan} value={includedFillings.requiredTotal} onChange={(e) => change({ customization: { ...draft.customization, includedFillings: { ...includedFillings, requiredTotal: Number(e.target.value) } } })} /></label>
          </div>
          {optionRows('filling', includedFillings.choices)}
        </>}
      </fieldset>
      <fieldset className="space-y-3 border-t border-border pt-5">
        <legend className="font-editorial text-2xl">Paid add-ons</legend>
        <p className="text-xs text-muted">One portion per listed choice. Removing a choice only removes it from this product.</p>
        {optionRows('addon', toppings)}
        {!!toppings.length && (
        <div>
          <p className="text-sm font-semibold">Maximum different add-ons per item</p>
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
        )}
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
          {broths.length > 0 ? `Broth: ${broths.find(({ id }) => id === draft.customization.defaultBrothId)?.name || 'Customer chooses one'}` : 'No broth choice'}
          {includedFillings ? ` · ${includedFillings.requiredTotal} fillings included` : ''}
          {` · Up to ${draft.maxToppings} add-ons`}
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
      {dirty && issues.some((issue) => issue.path[0] === 'customization') && (
        <p role="status" className="text-sm text-error">{issues.find((issue) => issue.path[0] === 'customization')?.message}</p>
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
