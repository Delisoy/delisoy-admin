"use client";
import { ChevronDown, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  catalogProductSchema,
  describeFixedFillings,
  iceOptions,
  productCategories,
  tangyuanFillingIds,
  tangyuanId,
  type CatalogChoice,
  type CatalogProduct,
} from "@/lib/catalog";
import { money } from "@/lib/workspace";
import { OptionChips } from "./option-chips";
import { CatalogImageField, uploadCatalogImage } from './catalog-image-field';
import { Modal } from './modal';

const input =
  "mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-[#8b9080] bg-surface px-3 text-base font-normal focus-visible:outline-2 focus-visible:outline-ring aria-invalid:border-error disabled:bg-soft disabled:text-muted";
const button =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-semibold transition-colors duration-fast motion-reduce:transition-none hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const optionLimit = { broth: 20, filling: 20, addon: 100 };
const blankChoice = (): CatalogChoice => ({ id: crypto.randomUUID(), name: '', description: '', price: 0 });
const temperatures = (p: CatalogProduct) =>
  p.temperatures ??
  (p.customization.temperature ? (["Cold", "Warm"] as const) : []);
const sections = ['Basic information', 'Customization', 'Availability'] as const;

export function ProductEditor({
  product,
  onSave,
  onClose,
  isNew,
  available,
}: {
  product: CatalogProduct;
  onSave: (product: CatalogProduct) => void | Promise<void>;
  onClose: () => void;
  isNew: boolean;
  available: boolean;
}) {
  const [draft, setDraft] = useState(product);
  const [error, setError] = useState("");
  const [operation, setOperation] = useState<'save' | 'upload'>();
  const busy = !!operation;
  const lock = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [section, setSection] = useState<(typeof sections)[number]>(sections[0]);
  const [openOption, setOpenOption] = useState<string>();
  const dirty = JSON.stringify(draft) !== JSON.stringify(product);
  const [feedback, setFeedback] = useState("");
  const [priceFocused, setPriceFocused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const parsed = catalogProductSchema.safeParse(draft);
  const issues = parsed.success || !dirty ? [] : parsed.error.issues;
  const customizationErrors = new Set(['customization', 'sugarLevels', 'defaultSugar', 'temperatures', 'iceLevels', 'defaultIce', 'maxToppings']);
  const sectionHasErrors = (name: typeof section) => issues.some(issue => name === 'Customization' ? customizationErrors.has(String(issue.path[0])) : name === 'Basic information' && !customizationErrors.has(String(issue.path[0])));
  function requestClose() {
    if (lock.current) return;
    if (dirty) setConfirming(true);
    else onClose();
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function change(patch: Partial<CatalogProduct>) {
    setDraft((p) => ({ ...p, ...patch }));
    setError("");
    setFeedback('');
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
      name: key,
      "aria-invalid": issues.some((i) => i.path[0] === key),
      "aria-describedby": key === 'category' || key === 'customization' || key === 'defaultIce' ? undefined : `hint-${key}${issues.some(i => i.path[0] === key) ? ` error-${key}` : ''}`,
    };
  }
  function setSugars(levels: number[]) {
    const defaultSugar = levels.includes(draft.defaultSugar as number)
      ? draft.defaultSugar
      : (levels[0] ?? null);
    change({ sugarLevels: levels, defaultSugar });
    if (defaultSugar !== draft.defaultSugar)
      setFeedback(
        defaultSugar === null
          ? "Sugar customization disabled."
          : `Default sugar updated to ${defaultSugar}%.`,
      );
  }
  function setIce(levels: CatalogProduct["iceLevels"]) {
    const defaultIce = levels.includes(
      draft.defaultIce as (typeof levels)[number],
    )
      ? draft.defaultIce
      : (levels[0] ?? null);
    change({ iceLevels: levels, defaultIce });
    if (defaultIce !== draft.defaultIce)
      setFeedback(
        defaultIce
          ? `Default ice updated to ${defaultIce}.`
          : "Ice customization disabled.",
      );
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
    if (lock.current) return;
    lock.current = true;
    setError("");
    setOperation('upload');
    try {
      apply(await uploadCatalogImage(file));
      setFeedback("Image uploaded. Save changes to publish it.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read image.");
    } finally {
      lock.current = false;
      setOperation(undefined);
    }
  }
  const { broths = [], includedFillings, toppings } = draft.customization;
  const isTangyuan = draft.id === tangyuanId;
  function updateOptions(kind: keyof typeof optionLimit, update: (rows: CatalogChoice[]) => CatalogChoice[]) {
    setError('');
    setFeedback('');
    setDraft((current) => {
      const c = current.customization;
      if (kind === 'broth') {
        const next = update(c.broths ?? []);
          return { ...current, customization: { ...c, broths: next.length || c.broths ? next : undefined, defaultBrothId: next.some(({ id }) => id === c.defaultBrothId) ? c.defaultBrothId : undefined } };
      }
      if (kind === 'filling' && c.includedFillings) return { ...current, customization: { ...c, includedFillings: { ...c.includedFillings, choices: update(c.includedFillings.choices) } } };
      if (kind !== 'addon') return current;
      const next = update(c.toppings);
      return { ...current, maxToppings: current.maxToppings === c.toppings.length ? next.length : Math.min(current.maxToppings, next.length), customization: { ...c, toppings: next } };
    });
  }
  function optionRows(kind: keyof typeof optionLimit, rows: CatalogChoice[]) {
    const label = kind === 'addon' ? 'add-on' : kind;
    const key = kind === 'addon' ? 'toppings' : kind === 'broth' ? 'broths' : 'includedFillings';
    return <div className="min-w-0 space-y-2">
      {!rows.length && <p className="text-sm text-muted">No {label} options yet.</p>}
      {rows.map((option, index) => {
        const optionIssues = issues.filter(issue => issue.path[0] === 'customization' && issue.path[1] === key && (kind === 'filling' ? issue.path[3] : issue.path[2]) === index);
        const patch = (value: Partial<CatalogChoice>) => updateOptions(kind, (list) => list.map((row) => row.id === option.id ? { ...row, ...value } : row));
        const optionId = `${formId}-${kind}-${option.id}`;
        const isOpen = openOption === optionId;
        return <div key={option.id} className="min-w-0 rounded-lg border border-border bg-surface">
          <button type="button" aria-expanded={isOpen} aria-controls={optionId} onClick={() => setOpenOption(isOpen ? undefined : optionId)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-primary hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring">
            <ChevronDown size={16} aria-hidden="true" className={`shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
            <span className="min-w-0 flex-1 wrap-anywhere">{option.name || `New ${label} ${index + 1}`}{optionIssues.length > 0 && <span className="ml-2 text-xs text-error">Check fields</span>}</span>
            <span className="shrink-0 text-xs tabular-nums">{kind === 'addon' ? `+${money(option.price)}` : 'Included'}</span>
          </button>
          <div id={optionId} hidden={!isOpen} className="border-t border-border bg-cream/35 p-3 motion-safe:transition-opacity motion-safe:duration-fast motion-safe:starting:opacity-0">
          <div className="grid gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
            <label className="min-w-0 text-sm font-semibold">Option name<input className={input} maxLength={160} value={option.name} onChange={(e) => patch({ name: e.target.value })} /></label>
            {kind === 'addon' && <>
              <label className="text-sm font-semibold">Additional price (Rp)<input className={input} type="number" inputMode="numeric" min={0} max={10000000} value={option.price} onChange={(e) => patch({ price: Number(e.target.value) })} /></label>
              <label className="text-sm font-semibold">Portion label<input className={input} maxLength={60} placeholder="e.g. 1 pc" value={option.portion ?? ''} onChange={(e) => patch({ portion: e.target.value || undefined })} /></label>
            </>}
            <label className="text-sm font-semibold">Option description<input className={input} maxLength={1000} value={option.description} onChange={(e) => patch({ description: e.target.value })} /></label>
            <div className="sm:col-span-2"><CatalogImageField image={option.image} kind={kind} busy={busy} onChange={(image) => patch({ image })} onUpload={(file) => upload(file, (image) => patch({ image }))} /></div>
          </div>
          {optionIssues.map(issue => <p key={`${issue.path.join('.')}:${issue.message}`} className="mt-2 text-xs text-error">{issue.message}</p>)}
           {kind === 'filling' && isTangyuan && tangyuanFillingIds.includes(option.id)
             ? <p className="mt-3 text-xs text-muted">Part of the fixed Tangyuan mix.</p>
             : <button type="button" className={`${button} mt-3 cursor-pointer`} aria-label={`Remove ${option.name || label}`} onClick={() => updateOptions(kind, (list) => list.filter(({ id }) => id !== option.id))}>Remove {label}</button>}
          </div>
        </div>;
      })}
      <button type="button" className={button} disabled={rows.length >= optionLimit[kind]} onClick={() => {
        const choice = blankChoice();
        updateOptions(kind, list => [...list, choice]);
        const id = `${formId}-${kind}-${choice.id}`;
        setOpenOption(id);
        requestAnimationFrame(() => document.getElementById(id)?.querySelector('input')?.focus());
      }}><Plus size={15} aria-hidden="true" /> Add {label}</button>
    </div>;
  }
  return (
    <Modal title={isNew ? 'Add product' : `Edit ${product.name}`} onClose={requestClose} busy={busy} wide
      confirmation={confirming ? { onKeep: () => setConfirming(false), onDiscard: onClose } : undefined}
      toolbar={<div role="group" aria-label="Product form sections" className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-1 border-b border-border bg-cream/35 px-2 sm:px-5">
        {sections.map(name => <button key={name} type="button" aria-pressed={section === name} onClick={() => {
          setSection(name);
          form.current?.closest('[data-dialog-body]')?.scrollTo(0, 0);
        }} className="min-h-11 cursor-pointer px-1 py-2 text-xs font-semibold text-primary hover:bg-sage/25 aria-pressed:bg-sage/35 aria-pressed:shadow-[inset_0_-2px_var(--deep-moss)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:text-sm">{name}{sectionHasErrors(name) && <span className="block text-[11px] text-error">Check fields</span>}</button>)}
      </div>}
      footerStatus={error ? <p role="alert" className="text-error">{error}</p> : operation === 'upload' ? 'Uploading image…' : feedback || (!dirty ? 'No unsaved changes' : parsed.success ? 'Unsaved changes' : 'Check highlighted sections before saving.')}
      footer={<button form={formId} type="submit" disabled={busy || !dirty || !parsed.success} className="min-h-11 cursor-pointer rounded-lg bg-primary px-4 text-sm font-semibold text-surface hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50">{operation === 'save' ? 'Saving…' : isNew ? 'Add product' : 'Save changes'}</button>}
    ><form
      id={formId}
      ref={form}
      noValidate
      autoComplete="off"
      onSubmit={async (e) => {
        e.preventDefault();
        if (lock.current || !dirty || !parsed.success) return;
        lock.current = true;
        setError('');
        try {
          setOperation('save');
          await onSave(parsed.data);
        } catch (error) {
          setError(`Could not save product. ${error instanceof Error ? error.message : 'Try again.'} Your edits are still here.`);
        } finally {lock.current = false; setOperation(undefined);}
      }}
    >
      <fieldset disabled={busy} className="min-w-0">
      <section hidden={section !== 'Basic information'} className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:gap-6 lg:space-y-0" aria-label="Basic information">
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-1 font-editorial text-xl text-primary">Product details</legend>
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
            draft.id === 'custom-bowl' ? 'Stored catalog price' : 'Base price',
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
            draft.id === 'custom-bowl' ? 'The bowl is priced from the selected base, broth, and add-ons, not this field.' : 'Before toppings and other extras.',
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
      </fieldset>
      <fieldset className="min-w-0 space-y-3 self-start border-t border-border pt-3 lg:rounded-lg lg:border lg:p-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Product image</legend>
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
      </section>
      <section hidden={section !== 'Customization'} className="space-y-5" aria-label="Customization">
      <fieldset className="min-w-0 space-y-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Sugar levels</legend>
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
      <fieldset className="min-w-0 space-y-3 border-t border-border pt-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Temperature & ice</legend>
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
      <fieldset className="min-w-0 space-y-3 border-t border-border pt-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Broth</legend>
        <p className="text-xs text-muted">When options are listed, customers choose one broth at no extra charge.</p>
        {optionRows('broth', broths)}
        {!!broths.length && <label className="block text-sm font-semibold">Default broth
          <select className={input} value={draft.customization.defaultBrothId ?? ''} onChange={(e) => change({ customization: { ...draft.customization, defaultBrothId: e.target.value || undefined } })}>
            <option value="">No default (customer chooses)</option>
            {broths.map(({ id, name }) => <option key={id} value={id}>{name || 'Unnamed broth'}</option>)}
          </select>
        </label>}
      </fieldset>
      <fieldset className="min-w-0 space-y-3 border-t border-border pt-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Included fillings</legend>
        {isTangyuan && includedFillings ? <>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-soft active:bg-sage/35 has-disabled:cursor-not-allowed">
            <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed"
              aria-describedby={`${formId}-filling-mode-help`} checked={includedFillings.mode !== 'fixed'}
              onChange={(e) => change({ customization: { ...draft.customization, includedFillings: { ...includedFillings, mode: e.target.checked ? 'custom' : 'fixed' } } })} />
            Allow customers to choose fillings
          </label>
          <p id={`${formId}-filling-mode-help`} className="text-sm text-muted">
            {includedFillings.mode === 'fixed' ? `Fixed mix per bowl: ${describeFixedFillings(draft)}.` : 'Customers choose exactly 3 pieces per bowl. They can mix or repeat flavors.'}
          </p>
        </> : !isTangyuan && <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-primary" checked={!!includedFillings}
            onChange={(e) => change({ customization: { ...draft.customization, includedFillings: e.target.checked ? { label: 'Choose fillings', requiredTotal: 3, choices: [] } : undefined } })} />
          Require a filling selection
        </label>}
        {!includedFillings && <p className="text-sm text-muted">No filling selection is required.</p>}
        {includedFillings && <>
          <p className="text-xs text-muted">Paid add-ons never count toward the included fillings.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold">Group label<input className={input} maxLength={80} value={includedFillings.label} onChange={(e) => change({ customization: { ...draft.customization, includedFillings: { ...includedFillings, label: e.target.value } } })} /></label>
            <label className="text-sm font-semibold">Required total<input className={input} type="number" min={1} max={20} inputMode="numeric" readOnly={isTangyuan} value={includedFillings.requiredTotal} onChange={(e) => change({ customization: { ...draft.customization, includedFillings: { ...includedFillings, requiredTotal: Number(e.target.value) } } })} /></label>
          </div>
          {optionRows('filling', includedFillings.choices)}
        </>}
      </fieldset>
      <fieldset className="min-w-0 space-y-3 border-t border-border pt-3">
        <legend className="pr-3 font-editorial text-xl text-primary">Paid add-ons</legend>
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
        {draft.name} · {draft.id === 'custom-bowl' ? 'Priced by selection' : money(draft.price)}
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
      {issues.filter(issue => customizationErrors.has(String(issue.path[0]))).length > 0 &&
        <ul className="list-disc space-y-1 rounded-lg bg-error/5 p-3 pl-7 text-sm text-error" aria-label="Customization errors">
          {[...new Set(issues.filter(issue => customizationErrors.has(String(issue.path[0]))).map(issue => issue.message))].map(message => <li key={message}>{message}</li>)}
        </ul>}
      </section>
      <section hidden={section !== 'Availability'} className="space-y-4" aria-label="Availability">
        <div className="rounded-lg border border-border p-4">
          <h3 className="font-semibold text-primary">Menu visibility</h3>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={draft.active} onChange={e => change({ active: e.target.checked })} />
            Show on the customer menu and POS
          </label>
          <p className="text-sm text-muted">Inactive products are hidden. Existing orders keep their original items and prices.</p>
        </div>
        <div className="rounded-lg border border-border p-4">
          <h3 className="font-semibold text-primary">Ordering availability</h3>
          {!isNew && <p className="mt-1 text-sm font-semibold">{available ? 'Available' : 'Sold out'}</p>}
          <p className="mt-1 text-sm text-muted">{isNew ? 'After adding the product, use the catalog list to pause ordering.' : 'Use the availability switch in the catalog list to pause ordering without hiding the product.'}</p>
        </div>
      </section>
      </fieldset>
    </form></Modal>
  );
}
