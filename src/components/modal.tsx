'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

const scrollLocks = new WeakMap<HTMLElement, { count: number; overflow: string }>();

export function Modal({ title, children, onClose, busy = false, wide = false, toolbar, footer, footerStatus, confirmation, cancelLabel = 'Cancel' }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean | 'fit'; cancelLabel?: string | false;
  toolbar?: ReactNode; footer?: ReactNode; footerStatus?: ReactNode;
  confirmation?: { onKeep: () => void; onDiscard: () => void };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const wasConfirming = useRef(false);
  const close = useRef<HTMLButtonElement>(null);
  const backdropPressed = useRef(false);
  const heading = useId();
  const description = useId();
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const surfaces = [document.body, document.getElementById('workspace-content')].filter((node): node is HTMLElement => !!node);
    const dialog = ref.current;
    dialog?.showModal();
    surfaces.forEach(node => {
      const lock = scrollLocks.get(node) ?? { count: 0, overflow: node.style.overflow };
      lock.count++;
      scrollLocks.set(node, lock);
      node.style.overflow = 'hidden';
    });
    return () => {
      dialog?.close();
      surfaces.forEach(node => {
        const lock = scrollLocks.get(node);
        if (lock && --lock.count === 0) {
          node.style.overflow = lock.overflow;
          scrollLocks.delete(node);
        }
      });
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  const confirming = !!confirmation;
  useEffect(() => {
    if (confirming) keep.current?.focus();
    else if (wasConfirming.current) {
      const target = previousFocus.current;
      previousFocus.current = null;
      if (target?.getClientRects().length) target.focus();
      else close.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);
  function dismiss() {
    if (busy) return;
    if (confirmation) { confirmation.onKeep(); return; }
    previousFocus.current = document.activeElement as HTMLElement | null;
    onClose();
  }
  return <dialog ref={ref} aria-labelledby={heading} aria-describedby={confirming ? description : undefined}
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onPointerDown={event => { backdropPressed.current = event.target === event.currentTarget; }}
    onClick={event => { if (backdropPressed.current && event.target === event.currentTarget) dismiss(); backdropPressed.current = false; }}
    className={`fixed inset-0 m-auto max-h-none w-[calc(100%-2rem)] overflow-clip rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-[#20291b]/40 motion-safe:transition-[opacity,translate] motion-safe:duration-fast motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0 ${wide && !confirming ? 'max-w-[54rem] max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:border-0' : 'max-w-xl'}`}>
    <div className={`grid max-h-[calc(100dvh-1.5rem)] grid-rows-[auto_auto_minmax(0,1fr)_auto] ${wide && !confirming ? `max-sm:h-dvh max-sm:max-h-dvh ${wide === 'fit' ? '' : 'h-[min(50rem,calc(100dvh-2rem))]'}` : ''}`}>
      <div className="row-start-1 flex min-w-0 items-center justify-between gap-2 border-b border-border bg-cream/65 px-4 py-2 sm:px-6">
        <h2 id={heading} className="min-w-0 wrap-anywhere font-editorial text-xl text-primary sm:text-2xl">{confirming ? 'Discard unsaved changes?' : title}</h2>
        <button ref={close} type="button" aria-label="Close dialog" onClick={dismiss} disabled={busy} className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"><X size={20} aria-hidden="true" /></button>
      </div>
      {toolbar && <div className="row-start-2 min-w-0" hidden={confirming}>{toolbar}</div>}
      <div data-dialog-body className="row-start-3 min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 sm:p-6" hidden={confirming}>{children}</div>
      {footer && <div className="row-start-4 min-w-0 border-t border-border bg-surface px-4 py-2 sm:px-6" hidden={confirming}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div aria-live="polite" className="min-w-0 flex-1 basis-44 wrap-anywhere text-xs text-muted">{footerStatus}</div>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            {cancelLabel && <button type="button" disabled={busy} onClick={dismiss} className="min-h-11 cursor-pointer rounded-lg border border-border px-3 text-sm font-semibold hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50">{cancelLabel}</button>}
            {footer}
          </div>
        </div>
      </div>}
      {confirmation && <>
        <p id={description} className="row-start-3 overflow-y-auto px-4 py-5 text-sm text-muted sm:px-6">Changes to this product will be lost if you close the editor.</p>
        <div className="row-start-4 flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3 sm:px-6">
          <button ref={keep} type="button" onClick={confirmation.onKeep} className="min-h-11 cursor-pointer rounded-lg border border-border px-3 text-sm font-semibold hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring">Keep editing</button>
          <button type="button" onClick={confirmation.onDiscard} className="min-h-11 cursor-pointer rounded-lg border border-error/40 px-3 text-sm font-semibold text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-ring">Discard changes</button>
        </div>
      </>}
    </div>
  </dialog>;
}
