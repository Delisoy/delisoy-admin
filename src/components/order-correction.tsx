'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { fetchOrder } from '@/lib/store';
import { money, type Order } from '@/lib/workspace';
import { Modal } from './modal';

type Addon = { id: string; name: string; unitPrice: number };
type Line = { id: string; name: string; quantity: number; baseSummary: string; includedCount: number; addons: Addon[] };
type Correction = { revision: string; total: number; requiresPayment: boolean; willVerifyPayment: boolean; blocked: string | null; lines: Line[];
  history: { revision: string; actor: string; reason: string; date: string; originalTotal: number; correctedTotal: number; removed: (Addon & { quantity: number })[]; qrisReceived: number | null }[] };

const control = 'min-h-11 cursor-pointer rounded-lg border border-ring bg-surface px-3 text-sm font-semibold hover:bg-soft active:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50';
const primary = 'min-h-11 cursor-pointer rounded-lg border border-primary bg-primary px-3 text-sm font-semibold text-surface hover:bg-primary-hover active:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-ring bg-surface px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50';

export function OrderCorrection({ order, path, disabled, onSaved, onReload }: {
  order: Order; path: string; disabled: boolean; onSaved: (updated: Order) => Promise<void>; onReload: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const query = useQuery({ queryKey: ['order-correction', order.id, order.status, order.payment, order.paymentProof?.uploadedAt, order.costs?.total],
    queryFn: () => api<Correction>(`${path}/correction`), retry: false });
  const data = query.data;
  useEffect(() => {
    if (saved) status.current?.focus({ preventScroll: true });
  }, [saved]);
  return <>
    {saved && <div ref={status} tabIndex={-1} role="status" className="mt-3 rounded text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring">Order corrected.</div>}
    {query.isPending && <p role="status" className="mt-3 text-sm text-muted">Checking whether this order can be edited…</p>}
    {query.isError && <div className="mt-3 flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-error">Could not load order editing details.</p>
      <button type="button" className={control} disabled={query.isFetching} onClick={() => void query.refetch()}>Retry edit details</button>
    </div>}
    {data?.blocked && <p className="mt-3 text-sm text-muted">{data.blocked}</p>}
    {data && !data.blocked && <button type="button" disabled={disabled} className={`${control} mt-3`} onClick={() => { setSaved(false); setOpen(true); }}>Edit order</button>}
    {data && data.history.length > 0 && <details className="mt-4 border-t border-border pt-2">
      <summary className="content-center min-h-11 cursor-pointer rounded text-sm font-semibold text-primary hover:underline active:underline focus-visible:outline-2 focus-visible:outline-ring">Order edit history</summary>
      <ol className="space-y-3 py-2 text-sm">
        {data.history.map(edit => <li key={edit.revision} className="wrap-anywhere border-b border-border pb-3 last:border-0">
          <p className="font-semibold">{money(edit.originalTotal)} to {money(edit.correctedTotal)}</p>
          <p>Removed: {edit.removed.map(addon => `${addon.quantity} × ${addon.name}`).join(', ')}</p>
          <p>{edit.reason}</p>
          {edit.qrisReceived !== null && <p>QRIS received: {money(edit.qrisReceived)}</p>}
          <p className="mt-1 text-muted">{edit.actor} · <time dateTime={edit.date}>{new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(edit.date))} WIB</time></p>
        </li>)}
      </ol>
    </details>}
    {open && data && <CorrectionEditor initial={data} order={order} path={path} onClose={() => setOpen(false)}
      onReload={async () => { await onReload(); const result = await query.refetch(); if (result.error) throw result.error; setOpen(false); }}
      onSaved={async updated => { setOpen(false); await onSaved(updated); setSaved(true); }} />}
  </>;
}

function CorrectionEditor({ initial, order, path, onClose, onSaved, onReload }: {
  initial: Correction; order: Order; path: string; onClose: () => void; onSaved: (order: Order) => Promise<void>; onReload: () => Promise<void>;
}) {
  const [details] = useState(initial);
  const [lineId, setLineId] = useState(details.lines[0]?.id);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshOrder, setRefreshOrder] = useState(false);
  const saving = useRef(false);
  const formId = useId();
  const { register, control: formControl, handleSubmit } = useForm({ defaultValues: { reason: '', received: '', checked: false } });
  const { reason, received, checked } = useWatch({ control: formControl });
  const line = details.lines.find(item => item.id === lineId);
  const selected = line?.addons.filter(addon => removed.includes(addon.id)) ?? [];
  const correctedTotal = details.total - selected.reduce((sum, addon) => sum + addon.unitPrice * (line?.quantity ?? 0), 0);
  const receivedAmount = received && /^\d{1,10}$/.test(received) ? Number(received) : null;
  const mismatch = details.requiresPayment && receivedAmount !== correctedTotal;
  const canSave = !!line && !!selected.length && !!checked && (reason?.trim().length ?? 0) >= 3 && !mismatch && !refreshOrder;

  async function save(values: { reason: string; received: string; checked: boolean }) {
    if (!canSave || !line || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await fetchOrder(`${path}/correction`, 'PATCH', { revision: details.revision, itemId: line.id,
        addonIds: removed, reason: values.reason.trim(), qrisReceived: details.requiresPayment ? Number(values.received) : null });
      await onSaved(updated);
    } catch (cause) {
      setRefreshOrder(cause instanceof ApiError && cause.status === 409);
      setError(cause instanceof Error ? cause.message : 'Could not save the correction.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <Modal title={`Edit order ${order.queue ?? order.id}`} busy={busy} onClose={onClose} footerStatus={busy ? refreshOrder ? 'Reloading order…' : 'Saving order correction…' : 'The order number and queue stay the same.'}
    footer={<button type="submit" form={formId} disabled={busy || !canSave} className={primary}>Save changes</button>}>
    <form id={formId} className="space-y-5 text-sm" onSubmit={event => void handleSubmit(save)(event)}>
      {details.lines.length > 1 && <label className="block font-semibold">Item to correct
        <select className={`${field} cursor-pointer`} disabled={busy} value={lineId} onChange={event => { setLineId(event.target.value); setRemoved([]); }}>
          {details.lines.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.quantity} × {item.name}</option>)}
        </select>
      </label>}
      {line && <div className="space-y-3">
        <h3 className="font-editorial text-xl text-primary wrap-anywhere">{line.quantity} × {line.name}</h3>
        {(!!line.includedCount || line.baseSummary) && <div className="rounded-lg bg-soft px-3 py-2 wrap-anywhere">
          <p className="font-semibold">{line.includedCount ? 'Included in the bowl' : 'Item options'}</p>
          {!!line.includedCount && <p>{line.includedCount} pieces per bowl. These stay in the order.</p>}
          {line.baseSummary && <p className="text-muted">{line.baseSummary}</p>}
        </div>}
        <fieldset disabled={busy}>
          <legend className="font-semibold">Paid add-ons</legend>
          <p className="mb-1 text-muted">Select the add-ons to remove from this item.</p>
          {line.quantity > 1 && <p className="text-muted">This applies to all {line.quantity} portions of this item.</p>}
          {line.addons.map(addon => <label key={addon.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border py-2 hover:bg-soft active:underline has-disabled:cursor-not-allowed">
            <input type="checkbox" checked={removed.includes(addon.id)} className="size-5 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed" onChange={event => setRemoved(event.target.checked ? [...removed, addon.id] : removed.filter(id => id !== addon.id))} />
            <span className="flex-1 wrap-anywhere">Remove {addon.name}</span><span className="tabular-nums">{money(addon.unitPrice * line.quantity)}</span>
          </label>)}
        </fieldset>
      </div>}
      <dl aria-live="polite" className="space-y-1 border-y border-border py-3 tabular-nums">
        <div className="flex justify-between gap-2"><dt>Original total</dt><dd>{money(details.total)}</dd></div>
        <div className="flex justify-between gap-2 text-muted"><dt>Removed add-ons</dt><dd>{money(details.total - correctedTotal)}</dd></div>
        <div className="flex justify-between gap-2 pt-1 font-semibold text-primary"><dt>Corrected total</dt><dd>{money(correctedTotal)}</dd></div>
      </dl>
      {details.requiresPayment ? <div>
        <label className="block font-semibold">QRIS amount received (Rp)
          <input {...register('received')} className={field} inputMode="numeric" maxLength={10} autoComplete="off" disabled={busy} aria-describedby={`${formId}-payment`} />
        </label>
        <p id={`${formId}-payment`} className="mt-1 text-muted">Enter the amount from the merchant app. Only save if it matches the corrected total. {details.willVerifyPayment ? 'Saving also marks the QRIS payment as verified.' : 'Saving keeps the existing payment status.'} No money moves.</p>
        {received && mismatch && <p role="status" className="mt-1 text-error">Received amount must match {money(correctedTotal)}.</p>}
      </div> : <p className="text-muted">No payment or proof is recorded. If money was received, reconcile it before editing.</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 hover:underline active:underline has-disabled:cursor-not-allowed">
        <input {...register('checked')} type="checkbox" disabled={busy} className="size-5 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed" />
        <span>{details.requiresPayment ? 'I matched the payment in the merchant app.' : 'I checked that no QRIS payment was received.'}</span>
      </label>
      <label className="block font-semibold">Reason for correction
        <textarea {...register('reason')} required minLength={3} maxLength={200} disabled={busy} className={`${field} block font-normal`} rows={2} />
      </label>
      {order.status === 'Preparing' && <p className="text-muted">Tell the preparation team which add-ons were removed.</p>}
      {order.status === 'Ready' && <p className="text-muted">Check the packed order before handing it over.</p>}
      {order.status === 'Completed' && <p className="text-muted">Remove only add-ons that were not handed over. The pickup and any rewards already granted stay on record.</p>}
      {order.status === 'Cancelled' && <p className="text-muted">This correction does not reopen the cancelled order.</p>}
      {error && <p role="alert" className="text-error">{error}</p>}
      {refreshOrder && <button type="button" className={control} disabled={busy} onClick={async () => {
        setBusy(true);
        try { await onReload(); } catch { setError('Could not reload the order. Try again.'); } finally { setBusy(false); }
      }}>Reload order</button>}
    </form>
  </Modal>;
}
