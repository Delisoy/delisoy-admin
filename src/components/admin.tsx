"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  Leaf,
  Menu,
  Minus,
  Plus,
  Search,
  Settings2,
  ShoppingBag,
  ShoppingBasket,
  SlidersHorizontal,
  Sprout,
  Store,
  UtensilsCrossed,
  Wallet,
  X,
  MessageCircle,
} from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { zodResolver } from "@hookform/resolvers/zod";
import { products, broths } from "@/data/products";
import { type CatalogProduct, seedCatalog } from "@/lib/catalog";
import { ProductEditor } from "./product-editor";
import { OptionChips } from "./option-chips";
import { SidebarAccount } from "./auth-gate";
import type { Product } from "@/types/shop";
import { useWorkspace } from "@/lib/store";
import {
  costs,
  eventSchema,
  money,
  nextStatus,
  sourceLabel,
  stages,
  statusLabel,
  type Event,
  type Line,
  type Order,
  type Status,
} from "@/lib/workspace";

const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-surface transition-colors duration-fast motion-reduce:transition-none hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring";
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold transition-colors duration-fast motion-reduce:transition-none hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:opacity-45";
const input =
  "min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base transition-colors duration-fast outline-none focus:border-ring focus:ring-2 focus:ring-sage/50";
const panel = "rounded-2xl border border-border bg-surface";
const navigation = [
  { href: "/", id: "overview", label: "Overview", icon: LayoutDashboard },
  { href: "/orders", id: "orders", label: "Orders", icon: ClipboardList },
  { href: "/pos", id: "pos", label: "Point of sale", icon: ShoppingBasket },
  {
    href: "/preparation",
    id: "preparation",
    label: "Preparation",
    icon: UtensilsCrossed,
  },
  { href: "/products", id: "products", label: "Products", icon: Coffee },
  { href: "/event", id: "event", label: "Event & sales", icon: Settings2 },
];
const periodLabels = {
  Preorder_Open: "Preorder open",
  Preorder_Closed: "Preorder closed",
  Bazar_Open: "Bazaar open",
  Closed: "Sales closed",
};
const time = (date: string) =>
  new Date(date).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

function Badge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ${status === "Ready" ? "bg-sage/30 text-primary" : status === "Preparing" ? "bg-gold/20 text-[#70551c]" : status === "Cancelled" ? "bg-error/10 text-error" : status === "Completed" ? "bg-soft text-muted" : "bg-cream text-primary"}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabel(status)}
    </span>
  );
}
/** wa.me link with a ready-made message, or null when the order has no usable Indonesian mobile number. */
function whatsappLink(order: Order) {
  const digits = order.phone.replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `62${digits.slice(1)}` : digits.startsWith("8") ? `62${digits}` : digits;
  if (!/^628\d{7,12}$/.test(intl)) return null;
  const number = order.queue ?? order.id;
  const text = order.status === "Ready"
    ? `Halo ${order.name}, pesanan Delisoy ${number} sudah siap diambil di booth kami. Terima kasih!`
    : `Halo ${order.name}, ini Delisoy. Mengenai pesanan ${number} kamu: `;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
/** Paid, screenshot waiting for staff ("Check"), or nothing received yet ("Unpaid"). */
function paymentState(order: Order): "Paid" | "Check" | "Unpaid" {
  return order.payment === "Paid" ? "Paid" : order.paymentProof ? "Check" : "Unpaid";
}
function PaymentStatus({ order }: { order: Order }) {
  const state = paymentState(order);
  return <div className="text-xs leading-5">
    {state === 'Check'
      ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gold/25 px-2 py-0.5 font-semibold text-[#5c4410]"><span className="size-1.5 rounded-full bg-[#b07a12]" aria-hidden="true" />Check proof</span>
      : <span className={`font-semibold ${state === 'Paid' ? 'text-primary' : 'text-[#70551c]'}`}>{state === 'Paid' ? `Paid · ${order.method}` : 'Unpaid'}</span>}
    {order.payment === 'Unpaid' && <span className="block tabular-nums text-muted">{money(costs(order.items, order.costs).total)} {order.status === 'Cancelled' ? '· cancelled' : state === 'Check' ? 'to confirm' : 'due'}</span>}
  </div>;
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="px-6 py-16 text-center">
      <ShoppingBag className="mx-auto mb-4 text-muted" size={30} />
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-2 text-sm text-muted">{children}</p>
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
      trigger?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-[#20291b]/40"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-6 py-4">
        <h2 id="dialog-title" className="text-lg font-semibold">
          {title}
        </h2>
        <button
          aria-label="Close dialog"
          onClick={onClose}
          className="flex size-11 items-center justify-center rounded-full hover:bg-soft"
        >
          <X size={20} />
        </button>
      </div>
      <div className="p-6">{children}</div>
    </dialog>
  );
}

export function Admin({ screen }: { screen: string }) {
  const { workspace, ready, storageError, save } = useWorkspace();
  const [mobileNav, setMobileNav] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileNav) return;
    const trigger = document.activeElement as HTMLElement | null;
    const links = () => Array.from(sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? []).filter(item => item.checkVisibility());
    const desktop = window.matchMedia('(min-width: 1024px)');
    function onResize() { if (desktop.matches) setMobileNav(false); }
    links()[0]?.focus();
    function onKey(event: KeyboardEvent) {
      if (window.matchMedia('(min-width: 1024px)').matches) return;
      if (event.key === 'Escape' && !sidebar.current?.querySelector(':popover-open')) setMobileNav(false);
      if (event.key !== 'Tab') return;
      const items = links();
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onResize);
      trigger?.focus();
    };
  }, [mobileNav]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const orders = workspace.orders;
  const active = orders.filter(
    (o) => !["Completed", "Cancelled"].includes(o.status),
  );
  const selectedOrder = orders.find((o) => o.id === selected);
  async function updateOrder(id: string, patch: Partial<Order>, text: string) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try { await save({
      ...workspace,
      orders: orders.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      audit: [
        { id: crypto.randomUUID(), text, date: new Date().toISOString() },
        ...workspace.audit,
      ].slice(0, 60),
    }); setNotice(text); }
    catch(error) { setNotice(error instanceof Error ? error.message : 'Could not save order.'); }
    finally { savingRef.current = false; setSaving(false); }
  }
  function advance(order: Order) {
    const status = nextStatus(order.status);
    if (!status) return;
    if (status === "Completed" && order.payment !== "Paid") {
      setNotice("Record payment before completing this order.");
      return;
    }
    updateOrder(
      order.id,
      { status },
      `${order.id} marked ${statusLabel(status).toLowerCase()}.`,
    );
  }
  function exportOrders() {
    const csv = [
      ["Order", "Customer", "Source", "Status", "Payment", "Total", "Created"],
      ...orders.map((o) => [
        o.id,
        o.name,
        sourceLabel(o.source),
        o.status,
        o.payment,
        String(costs(o.items,o.costs).total),
        o.date,
      ]),
    ]
      .map((row) =>
        row
          .map(
            (v) =>
              `"${(/^[=+\-@\t\r]/.test(v) ? "'" : "") + v.replaceAll('"', '""')}"`,
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "delisoy-orders.csv";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Orders exported.");
  }
  const title = navigation.find((n) => n.id === screen)?.label ?? "Overview";
  return (
    <div className="fixed inset-0 h-dvh overflow-hidden">
      <a
        href="#main"
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-full bg-primary px-5 py-3 text-surface focus:translate-y-0"
      >
        Skip to content
      </a>
      {mobileNav && (
        <button
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        ref={sidebar}
        id="workspace-navigation"
        aria-label="Staff workspace"
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-[248px] flex-col overflow-hidden border-r border-border bg-cream p-5 transition-transform duration-normal motion-reduce:transition-none lg:visible lg:translate-x-0 ${mobileNav ? "visible translate-x-0" : "invisible -translate-x-full"}`}
      >
        <div className="shrink-0">
        <button type="button" aria-label="Close navigation" onClick={() => setMobileNav(false)} className="ml-auto flex size-11 items-center justify-center rounded-full hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring lg:hidden"><X size={20} /></button>
        <Link
          href="/"
          className="flex min-h-16 items-center gap-2.5 rounded-xl px-3 text-primary focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Image
            src="/images/branding/logo.png"
            alt="Delisoy · Overview"
            width={185}
            height={58}
            priority
            className="h-auto w-full"
          />
        </Link>
        <p className="mb-6 ml-3 mt-1 text-[10px] font-semibold uppercase tracking-[.22em] text-muted">
          The staff workspace
        </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-5">
        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[.16em] text-muted">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="space-y-1.5">
          {navigation.map((n) => (
            <Link
              key={n.id}
              href={n.href}
              aria-current={n.id === screen ? "page" : undefined}
              onClick={() => setMobileNav(false)}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${n.id === screen ? "bg-primary font-semibold text-surface" : "text-muted hover:bg-soft hover:text-primary"}`}
            >
              <n.icon size={19} strokeWidth={1.7} />
              {n.label}
              {n.id === "orders" && ready && (
                <span
                  className={`ml-auto rounded-md px-2 py-0.5 text-[11px] ${screen === "orders" ? "bg-white/15" : "bg-[#e9e7dc] text-primary"}`}
                >
                  {active.length}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="pt-8">
          <div className="rounded-2xl bg-sage/20 p-4">
            <Leaf size={20} className="text-primary" />
            <p className="mt-3 text-sm font-semibold">
              A little care, every order.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Your calm corner behind a busy booth.
            </p>
            <Link
              href="/event"
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Manage your event <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        </div>
        <div className="shrink-0 pt-2"><SidebarAccount /></div>
      </aside>
      <div inert={mobileNav || undefined} className="flex h-full min-w-0 flex-col lg:pl-[248px]">
        <header className="flex min-h-[76px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-surface px-5 py-3 md:px-8 xl:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
              aria-expanded={mobileNav}
              aria-controls="workspace-navigation"
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring lg:hidden"
            >
              <Menu size={20} />
            </button>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <Link href="/" className="hidden rounded text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-ring sm:inline">Workspace</Link>
              <ChevronRight size={14} aria-hidden="true" className="hidden shrink-0 text-muted sm:block" />
              <span aria-current="page" className="truncate font-semibold">{title}</span>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold ${["Preorder_Open", "Bazar_Open"].includes(workspace.event.period) ? "bg-sage/25 text-primary" : "bg-soft text-muted"}`}>
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              {periodLabels[workspace.event.period]}
            </span>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" id="workspace-content">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-gold/10 px-5 py-2.5 text-xs text-muted md:px-8 xl:px-10">
          <span>
            <strong>Bazaar workspace</strong>
            <span className="mx-2 opacity-40">/</span>Check the merchant app before recording a QRIS payment
          </span>
          <span className="hidden text-[11px] sm:block">
            {ready?'Workspace loaded':'Workspace loading or unavailable'}
          </span>
        </div>
        {storageError && (
          <div
            role="alert"
            className="bg-[#fbe8e5] px-6 py-3 text-sm text-error"
          >
            {storageError}
          </div>
        )}
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1600px] px-5 py-7 outline-none md:px-8 xl:px-10 xl:py-9"
        >
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs text-muted">
                {screen === "overview"
                  ? "A fresh start, a little soy."
                  : workspace.event.name}
              </p>
              <h1 className="font-editorial text-[32px] leading-tight md:text-[38px]">
                {screen === "overview" ? "Good things are on the menu." : title}
              </h1>
              <p className="mt-3 text-sm text-muted">
                {
                  {
                    overview:
                      "A little overview of your booth, from first order to final pickup.",
                    orders: "Every order, thoughtfully kept in one place.",
                    pos: "Fresh picks. Personal touches. One easy checkout.",
                    preparation:
                      "A clear view of what’s next, what’s cooking, and what’s ready.",
                    event: "Set the scene for your next Delisoy gathering.",
                    products: "Your familiar favorites, ready for the booth.",
                  }[screen]
                }
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {["overview", "orders"].includes(screen) && (
                <button
                  onClick={exportOrders}
                  disabled={!ready}
                  className={secondary}
                >
                  <ArrowDownToLine size={16} />
                  Export
                </button>
              )}
            </div>
          </div>
          {!ready ? (
            <div
              aria-busy="true"
              aria-label="Loading workspace"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`${panel} h-40 animate-pulse motion-reduce:animate-none`}
                />
              ))}
            </div>
          ) : (
            <>
              {screen === "overview" && (
                <Overview
                  orders={orders}
                  event={workspace.event}
                  audit={workspace.audit}
                  onSelect={setSelected}
                />
              )}
              {screen === "orders" && (
                <Orders orders={orders} onSelect={setSelected} />
              )}
              {screen === "preparation" && (
                <Preparation
                  orders={orders}
                  onSelect={setSelected}
                  onAdvance={(order) => order.status === 'Ready' ? setSelected(order.id) : advance(order)}
                  saving={saving}
                />
              )}
              {screen === "pos" && <POS onNotice={setNotice} />}
              {screen === "event" && <EventForm />}
              {screen === "products" && <Products />}
            </>
          )}
          <footer className="mt-10 flex flex-wrap justify-between gap-2 border-t border-border pt-5 text-[11px] text-muted">
            <span>
              Delisoy staff workspace <span className="mx-2">·</span> Made for a
              smoother bazaar
            </span>
            <span>Small moments. Thoughtfully served.</span>
          </footer>
        </main>
        </div>
      </div>
      <div
        aria-live="polite"
        role="status"
        className={`fixed bottom-5 left-5 right-5 z-50 mx-auto max-w-md rounded-2xl bg-primary px-5 py-4 text-sm text-surface shadow-lg ${notice ? "" : "hidden"}`}
      >
        {notice}
      </div>
      {selectedOrder && (
        <OrderDetail
          key={selectedOrder.id}
          saving={saving}
          order={selectedOrder}
          onClose={() => setSelected(undefined)}
          onAdvance={() => advance(selectedOrder)}
          onUpdate={(patch, text) => updateOrder(selectedOrder.id, patch, text)}
        />
      )}
    </div>
  );
}

function Overview({
  orders,
  event,
  audit,
  onSelect,
}: {
  orders: Order[];
  event: Event;
  audit: { id: string; text: string; date: string }[];
  onSelect: (id: string) => void;
}) {
  const active = orders.filter(
    (o) => !["Completed", "Cancelled"].includes(o.status),
  );
  const toCheck = orders.filter((o) => paymentState(o) === "Check" && o.status !== "Cancelled").length;
  const paid = orders
    .filter((o) => o.payment === "Paid" && o.status !== "Cancelled")
    .reduce((sum, o) => sum + costs(o.items,o.costs).total, 0);
  const metrics = [
    {
      label: "Total orders",
      value: String(orders.length).padStart(2, "0"),
      note: "Across all order sources",
      icon: ShoppingBag,
    },
    {
      label: "In preparation",
      value: String(active.filter((o) => o.status !== "Ready").length).padStart(
        2,
        "0",
      ),
      note: "Received & being prepared",
      icon: UtensilsCrossed,
    },
    {
      label: "Ready for pickup",
      value: String(active.filter((o) => o.status === "Ready").length).padStart(
        2,
        "0",
      ),
      note: "Waiting for a happy handoff",
      icon: CheckCheck,
    },
    {
      label: "Recorded payments",
      value: money(paid),
      note: toCheck ? `${toCheck} payment screenshot${toCheck === 1 ? "" : "s"} to check` : "Recorded by staff",
      icon: Wallet,
    },
  ];
  const popular = Object.values(
    orders
      .filter((o) => o.status !== "Cancelled")
      .flatMap((o) => o.items)
      .reduce<Record<string, { name: string; quantity: number; id: string }>>(
        (acc, item) => {
          acc[item.productId] ??= {
            name: item.name,
            quantity: 0,
            id: item.productId,
          };
          acc[item.productId].quantity += item.quantity;
          return acc;
        },
        {},
      ),
  )
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 3);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m, i) => (
          <section
            key={m.label}
            className={`${panel} p-5 ${i === 2 ? "bg-[#edf1e5]" : ""}`}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted">{m.label}</p>
              <m.icon size={19} strokeWidth={1.5} className="text-primary" />
            </div>
            <p
              className={`mt-5 font-semibold tracking-tight tabular-nums ${i === 3 ? "text-[25px]" : "text-[32px]"}`}
            >
              {m.value}
            </p>
            <p className="mt-2 text-[11px] text-muted">{m.note}</p>
          </section>
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section className={panel}>
            <div className="flex items-center justify-between gap-3 px-5 py-5 md:px-6">
              <div>
                <h2 className="text-base font-semibold">Orders at a glance</h2>
                <p className="mt-1 text-xs text-muted">
                  The latest from your booth
                </p>
              </div>
              <Link
                href="/orders"
                className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-primary"
              >
                View all <ArrowRight size={15} />
              </Link>
            </div>
            <OrderTable
              orders={orders.slice(0, 5)}
              onSelect={onSelect}
              compact
            />
          </section>
          <section className={panel}>
            <div className="flex items-center justify-between border-b border-border px-6 py-5">
              <h2 className="text-base font-semibold">
                A smooth path to pickup
              </h2>
              <Link
                href="/preparation"
                className="flex min-h-11 items-center gap-1 text-xs font-semibold"
              >
                Open preparation <ArrowUpRight size={15} />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-5 p-6 md:grid-cols-4">
              {stages.map((s, i) => (
                <div key={s}>
                  <div className="mb-3 flex items-center gap-3">
                    <span className="flex size-7 items-center justify-center rounded-full bg-soft text-xs text-primary">
                      {i + 1}
                    </span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  <p className="text-2xl font-semibold tabular-nums">
                    {orders.filter((o) => o.status === s).length}
                  </p>
                  <p className="mt-1 text-xs text-muted">{statusLabel(s)}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="space-y-6">
          <section className="relative overflow-hidden rounded-[22px] bg-primary text-surface">
            <Image
              src="/images/banners/soy-dessert-banner.png"
              alt="Delisoy soy desserts"
              width={700}
              height={400}
              className="h-36 w-full object-cover"
            />
            <div className="p-5">
              <p className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-[.12em] text-[#d7e2c8]">
                <Store size={12} />
                Your current event
              </p>
              <h2 className="font-editorial text-2xl leading-snug">
                {event.name}
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-[#e0e5d8]">
                {event.location}
              </p>
              <div className="mt-5 flex items-center justify-between border-t border-white/20 pt-4">
                <span className="text-xs text-[#e0e5d8]">
                  {periodLabels[event.period]}
                </span>
                <Link
                  aria-label="Manage event"
                  href="/event"
                  className="flex size-11 items-center justify-center rounded-full border border-white/30 hover:bg-white/10"
                >
                  <ArrowUpRight size={18} />
                </Link>
              </div>
            </div>
          </section>
          <section className={`${panel} p-5`}>
            <h2 className="font-semibold">Booth favorites</h2>
            <p className="mt-1 text-xs text-muted">
              By item quantity
            </p>
            <div className="mt-5 space-y-5">
              {popular.map((p, i) => (
                <div key={p.id} className="flex items-center gap-3">
                  <span className="text-[11px] text-muted">0{i + 1}</span>
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-soft">
                    {products.find((product) => product.id === p.id)?.image ? (
                      <Image
                        src={
                          products.find((product) => product.id === p.id)!
                            .image!
                        }
                        alt=""
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    ) : (
                      <Coffee className="m-3 text-primary" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-relaxed">
                      {p.name}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {p.quantity} items ordered
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      {audit.length > 0 && (
        <section className={`${panel} mt-6 p-6`}>
          <h2 className="font-semibold">Recent activity</h2>
          <div className="mt-3 divide-y divide-border">
            {audit.slice(0, 4).map((a) => (
              <div
                key={a.id}
                className="flex justify-between gap-4 py-3 text-xs"
              >
                <span>{a.text}</span>
                <time className="shrink-0 text-muted">{time(a.date)}</time>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function OrderTable({
  orders,
  onSelect,
  compact = false,
}: {
  orders: Order[];
  onSelect: (id: string) => void;
  compact?: boolean;
}) {
  if (!orders.length)
    return (
      <Empty title="No orders here yet">
        Try another filter or create a new order at the point of sale.
      </Empty>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="sr-only">
          Orders. Select an order number to see details.
        </caption>
        <thead className="border-y border-border bg-cream/60 text-xs text-muted">
          <tr>
            <th className="px-5 py-3 font-semibold">Order / customer</th>
            <th className="px-3 py-3 font-semibold">Source</th>
            <th className="px-3 py-3 font-semibold">Status</th>
            {!compact && <th className="px-3 py-3 font-semibold">Payment</th>}
            <th className="px-5 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {orders.map((o) => (
            <tr key={o.id} className="hover:bg-soft/40">
              <td className="px-5 py-3">
                <button
                  onClick={() => onSelect(o.id)}
                  className="min-h-11 text-left focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="font-semibold text-primary">{o.queue ?? o.id}</span>
                  <span className="mt-1 block whitespace-nowrap text-[11px] text-muted">
                    {o.name} <span className="px-1 opacity-50">·</span>{" "}
                    {time(o.date)}
                    {o.queue && <span className="opacity-60"> · {o.id}</span>}
                  </span>
                </button>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-muted">
                {sourceLabel(o.source)}
              </td>
              <td className="px-3 py-3">
                <Badge status={o.status} />
              </td>
              {!compact && (
                <td
                  className={`px-3 py-3 ${o.payment === "Paid" ? "text-primary" : "text-[#70551c]"}`}
                >
                  <PaymentStatus order={o} />
                </td>
              )}
              <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums">
                {money(costs(o.items,o.costs).total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Orders({
  orders,
  onSelect,
}: {
  orders: Order[];
  onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [source, setSource] = useState("All");
  const [payment, setPayment] = useState("All");
  const [method, setMethod] = useState("All");
  const filtered = orders.filter(
    (o) =>
      (status === "All" || o.status === status) &&
      (source === "All" || o.source === source) &&
      (payment === "All" || paymentState(o) === payment) &&
      (method === "All" || (o.payment === "Paid" && o.method === method)) &&
      `${o.queue ?? ""} ${o.id} ${o.name} ${o.phone}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  ).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
    <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3 xl:grid-cols-5">
      {[
        { label: 'Not started', count: orders.filter(o => o.status === 'Confirmed').length },
        { label: 'Preparing', count: orders.filter(o => o.status === 'Preparing').length },
        { label: 'Ready for pickup', count: orders.filter(o => o.status === 'Ready').length },
        { label: 'Payment to check', count: orders.filter(o => paymentState(o) === 'Check' && o.status !== 'Cancelled').length, filter: 'Check' },
        { label: 'Unpaid · no proof yet', count: orders.filter(o => paymentState(o) === 'Unpaid' && !['Completed', 'Cancelled'].includes(o.status)).length, filter: 'Unpaid' },
      ].map(item => item.filter
        ? <button key={item.label} type="button" onClick={() => { setPayment(item.filter); setStatus('All'); }} aria-pressed={payment === item.filter} className={`p-5 text-left transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-ring ${payment === item.filter ? 'bg-soft' : 'bg-surface'}`}><p className="text-xs text-muted">{item.label}</p><p className={`mt-3 text-3xl font-semibold tabular-nums ${item.filter === 'Check' && item.count ? 'text-[#8a5a00]' : ''}`}>{item.count}</p><p className="mt-1 text-[11px] text-muted">Tap to filter</p></button>
        : <div key={item.label} className="bg-surface p-5"><p className="text-xs text-muted">{item.label}</p><p className="mt-3 text-3xl font-semibold tabular-nums">{item.count}</p></div>)}
    </div>
    <section className={panel}>
      <div className="flex flex-wrap gap-1 border-b border-border p-3">
        {["All", ...stages, "Cancelled"].map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            aria-pressed={status === s}
            className={`min-h-11 rounded-lg px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-ring ${status === s ? "bg-primary text-surface" : "text-muted hover:bg-soft"}`}
          >
            {s === "All" ? "All orders" : statusLabel(s as Status)}{" "}
            <span className="ml-1 opacity-65">
              {orders.filter((o) => s === "All" || o.status === s).length}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 p-5">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search orders</span>
          <Search size={17} className="absolute left-3 top-3.5 text-muted" />
          <input
            className={`${input} pl-10`}
            placeholder="Search order, name, or phone…"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted">
          <SlidersHorizontal size={16} />
          <span className="sr-only">Order source</span>
          <select
            className={`${input} w-auto text-sm`}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="All">All sources</option>
            <option value="Preorder">Preorder</option>
            <option value="App_Onsite">App onsite</option>
            <option value="Cashier">Walk-in</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Payment status</span>
          <select
            className={`${input} w-auto text-sm`}
            value={payment}
            onChange={(e) => setPayment(e.target.value)}
          >
            <option value="All">All payments</option>
            <option value="Check">Check proof (screenshot uploaded)</option>
            <option value="Unpaid">Unpaid · no proof yet</option>
            <option value="Paid">Paid</option>
          </select>
        </label>
        <label><span className="sr-only">Recorded payment method</span><select className={`${input} w-auto text-sm`} value={method} onChange={e => setMethod(e.target.value)}><option value="All">All payment methods</option><option value="Cash">Paid · Cash</option><option value="QRIS">Paid · QRIS</option></select></label>
        {(search || method !== "All" ||
          status !== "All" ||
          source !== "All" ||
          payment !== "All") && (
          <button
            className={secondary}
            onClick={() => {
              setSearch("");
              setStatus("All");
              setSource("All");
              setPayment("All");
              setMethod("All");
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <OrderTable orders={filtered} onSelect={onSelect} />
      <div className="border-t border-border px-5 py-4 text-xs text-muted">
        Showing {filtered.length} of {orders.length} orders · newest first
      </div>
    </section>
    </>
  );
}

function OrderDetail({
  order,
  saving,
  onClose,
  onAdvance,
  onUpdate,
}: {
  order: Order;
  saving: boolean;
  onClose: () => void;
  onAdvance: () => void;
  onUpdate: (patch: Partial<Order>, text: string) => void;
}) {
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState("");
  const [paymentConfirm, setPaymentConfirm] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);
  const [rejectError, setRejectError] = useState("");
  const client = useQueryClient();
  const proofUrl = order.paymentProof
    ? `/api/admin/orders/${encodeURIComponent(order.id)}/payment-proof?v=${encodeURIComponent(order.paymentProof.uploadedAt)}`
    : "";
  async function reject() {
    setRejectBusy(true);
    setRejectError("");
    try {
      await api(`/admin/orders/${encodeURIComponent(order.id)}/payment-proof/reject`, "POST", { reason: rejectReason.trim() });
      await client.invalidateQueries({ queryKey: ["workspace"] });
      setRejecting(false);
      setRejectReason("");
    } catch (error) {
      setRejectError(error instanceof Error ? error.message : "Could not send it back. Try again.");
    } finally {
      setRejectBusy(false);
    }
  }
  const [pickupConfirm, setPickupConfirm] = useState(false);
  const [method, setMethod] = useState<Order["method"]>(order.method);
  const total = costs(order.items,order.costs);
  const next = nextStatus(order.status);
  const whatsapp = whatsappLink(order);
  return (
    <Modal title={order.queue ? `${order.queue} · ${order.id}` : order.id} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-editorial text-2xl">{order.name}</h3>
          <p className="mt-2 text-xs text-muted">
            {sourceLabel(order.source)} ·{" "}
            {new Date(order.date).toLocaleString("en-GB")}
          </p>
          <p className="mt-1 text-xs text-muted">
            {order.phone || "No phone recorded"}
          </p>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-primary hover:bg-soft"
            >
              <MessageCircle size={16} aria-hidden="true" /> Chat on WhatsApp
            </a>
          )}
        </div>
        <Badge status={order.status} />
      </div>
      {order.status !== 'Cancelled' && <ol aria-label="Order progress" className="my-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{stages.map((stage, index) => <li key={stage} aria-current={stage === order.status ? 'step' : undefined} className={`rounded-lg border px-3 py-3 text-xs ${index <= stages.indexOf(order.status as typeof stages[number]) ? 'border-sage bg-sage/15 text-primary' : 'border-border text-muted'}`}><span className="mb-2 block font-semibold">{index + 1}</span>{statusLabel(stage)}</li>)}</ol>}
      <div className="my-5 divide-y divide-border border-y border-border">
        {order.items.map((item) => (
          <div key={item.id} className="flex gap-3 py-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-soft text-xs font-semibold">
              {item.quantity}×
            </span>
            <div className="flex-1">
              <p className="text-sm font-semibold">{item.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {item.summary}
              </p>
            </div>
            <span className="text-xs font-semibold">
              {money(item.price * item.quantity)}
            </span>
          </div>
        ))}
      </div>
      {order.note && (
        <p className="mb-5 rounded-xl bg-soft p-3 text-sm">
          <strong>Order note: </strong>
          {order.note}
        </p>
      )}
      <div className="space-y-2 text-xs text-muted">
        {[
          ["Subtotal", total.subtotal],
          ["Packaging", total.packaging],
          ["Tax (10%)", total.tax],
        ].map(([label, amount]) => (
          <p key={label} className="flex justify-between">
            <span>{label}</span>
            <span>{money(Number(amount))}</span>
          </p>
        ))}
      </div>
      <p className="mt-4 flex justify-between text-lg font-semibold">
        <span>Total</span>
        <span>{money(total.total)}</span>
      </p>
      <div className="mt-5 rounded-2xl border border-border p-4">
        <div className="flex items-center justify-between">
          <PaymentStatus order={order} />
        </div>
        {order.paymentProof && (
          <div className="mt-4">
            <p className="text-xs font-semibold">
              Payment screenshot · uploaded {time(order.paymentProof.uploadedAt)}
            </p>
            <a href={proofUrl} target="_blank" rel="noreferrer" className="mt-2 block overflow-hidden rounded-xl border border-border bg-soft">
              {/* Private image behind the admin API; next/image adds nothing here. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={proofUrl} alt={`Payment screenshot for ${order.queue ?? order.id}`} className="max-h-96 w-full object-contain" />
            </a>
            <p className="mt-1 text-[11px] text-muted">Tap the image to open it full size.</p>
          </div>
        )}
        {order.payment === "Unpaid" && order.paymentNote && !order.paymentProof && (
          <p className="mt-3 rounded-lg bg-soft p-3 text-xs leading-relaxed">
            Screenshot sent back: {order.paymentNote}. Waiting for the customer to upload again.
          </p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted">
          {order.paymentProof && order.payment === "Unpaid"
            ? `Find a QRIS payment of ${money(total.total)} around ${time(order.paymentProof.uploadedAt)} in the merchant app, then confirm.`
            : "Check the merchant app (QRIS) or the cash before recording a payment."}
        </p>
        {order.payment === "Unpaid" && order.status !== "Cancelled" && (
          order.paymentProof ? (
            rejecting ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs font-semibold">Why can’t it be confirmed? The customer sees this.</p>
                <div className="flex flex-wrap gap-2">
                  {["Amount doesn’t match", "Payment not found in the merchant app", "Screenshot is unreadable"].map((text) => (
                    <button key={text} type="button" className={`${secondary} min-h-9 px-3 text-xs`} onClick={() => setRejectReason(text)}>{text}</button>
                  ))}
                </div>
                <label className="block text-xs">
                  <span className="sr-only">Reason</span>
                  <input className={input} value={rejectReason} maxLength={200} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for the customer" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button className={button} disabled={rejectBusy || rejectReason.trim().length < 2} onClick={() => void reject()}>
                    {rejectBusy ? "Sending…" : "Send back to customer"}
                  </button>
                  <button className={secondary} onClick={() => { setRejecting(false); setRejectError(""); }}>Back</button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className={button}
                  disabled={saving}
                  onClick={() => onUpdate({ payment: "Paid", method: "QRIS" }, `${order.queue ?? order.id}: QRIS payment confirmed from screenshot.`)}
                >
                  <Check size={16} /> Confirm QRIS payment
                </button>
                <button className={secondary} onClick={() => setRejecting(true)}>Reject screenshot</button>
              </div>
            )
          ) : (
            <>
            {paymentConfirm ? (
              <div className="mt-4 space-y-3">
                <label className="block text-xs">
                  Payment method
                  <select
                    className={`${input} mt-2`}
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as Order["method"])
                    }
                  >
                    <option>QRIS</option>
                    <option>Cash</option>
                  </select>
                </label>
                <p className="text-xs">
                  Confirm you checked receipt of {money(total.total)}. Method:{" "}
                  {method}. This is a manual record, not automatic verification.
                </p>
                <button
                  className={button}
                  disabled={saving}
                  onClick={() => {
                    onUpdate(
                      { payment: "Paid", method },
                      `${order.id}: payment recorded manually (${method}).`,
                    );
                    setPaymentConfirm(false);
                  }}
                >
                  <Check size={16} />
                  Confirm payment
                </button>
                <button
                  className={`${secondary} ml-2`}
                  onClick={() => setPaymentConfirm(false)}
                >
                  Back
                </button>
              </div>
            ) : (
              <button
                className={`${secondary} mt-3`}
                onClick={() => setPaymentConfirm(true)}
              >
                Record payment
              </button>
            )}
            </>
          )
        )}
        {rejectError && <p role="alert" className="mt-2 text-xs text-error">{rejectError}</p>}
      </div>
      {order.cancellationReason && (
        <p className="mt-4 text-sm text-error">
          Cancellation: {order.cancellationReason}
          {order.payment === "Paid" &&
            " · Payment remains recorded; refund must be handled separately."}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {next && (
          <button
            className={button}
            disabled={saving || (next === "Completed" && order.payment !== "Paid")}
            onClick={() => next === 'Completed' ? setPickupConfirm(true) : onAdvance()}
          >
            {saving ? 'Saving…' : next === 'Completed' ? 'Review pickup' : next === 'Preparing' ? 'Start preparing' : 'Mark ready'} <ArrowRight size={16} />
          </button>
        )}
        {!["Completed", "Cancelled"].includes(order.status) && (
          <button disabled={saving} className={secondary} onClick={() => setCancel(!cancel)}>
            Cancel order
          </button>
        )}
      </div>
      {pickupConfirm && next === 'Completed' && order.payment === 'Paid' && <section className="mt-5 rounded-xl border border-sage bg-sage/15 p-4" aria-label="Confirm pickup">
        <h3 className="text-sm font-semibold">Hand over {order.queue ?? order.id} to {order.name}</h3>
        <p className="mt-2 text-sm leading-6">Check the order number and all {order.items.reduce((sum, item) => sum + item.quantity, 0)} items before confirming. Payment recorded: {money(total.total)} · {order.method}.</p>
        <div className="mt-4 flex flex-wrap gap-2"><button disabled={saving} className={button} onClick={onAdvance}>{saving ? 'Saving…' : 'Confirm pickup'}</button><button disabled={saving} className={secondary} onClick={() => setPickupConfirm(false)}>Back</button></div>
      </section>}
      {next === "Completed" && order.payment !== "Paid" && (
        <p className="mt-3 text-xs text-error">
          Record payment before handing over this order.
        </p>
      )}
      {cancel && (
        <form
          className="mt-5 rounded-xl border border-[#e9c9c4] p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 3) return;
            onUpdate(
              { status: "Cancelled", cancellationReason: reason.trim() },
              `${order.id} cancelled: ${reason.trim()}`,
            );
            setCancel(false);
          }}
        >
          <label className="block text-sm font-semibold">
            Reason for cancellation
            <textarea
              required
              minLength={3}
              maxLength={200}
              className={`${input} mt-2 py-3`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="my-3 text-xs text-muted">
            This does not refund a payment. Refunds must be handled separately.
          </p>
          <button disabled={saving} className={`${button} bg-error hover:bg-[#862521]`}>
            Confirm cancellation
          </button>
        </form>
      )}
    </Modal>
  );
}

function Preparation({
  orders,
  saving,
  onSelect,
  onAdvance,
}: {
  orders: Order[];
  saving: boolean;
  onSelect: (id: string) => void;
  onAdvance: (order: Order) => void;
}) {
  const [tab, setTab] = useState<Status>("Confirmed");
  return (
    <>
      <p className="mb-5 text-sm leading-6 text-muted">Oldest orders first. Payment is required before pickup. Picked-up orders are available in <Link href="/orders" className="font-semibold text-primary underline underline-offset-4">Orders history</Link>.</p>
      <div className="mb-5 flex flex-wrap gap-2 lg:hidden">
        {stages.slice(0, 3).map((s) => (
          <button
            key={s}
            className={tab === s ? button : secondary}
            onClick={() => setTab(s)}
          >
            {statusLabel(s)}
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {stages.slice(0, 3).map((s) => {
          const list = orders
            .filter((o) => o.status === s)
            .sort((a, b) => a.date.localeCompare(b.date));
          return (
            <section
              key={s}
              className={`${tab !== s ? "hidden lg:block" : ""} min-w-0 rounded-2xl border border-border bg-cream/50 p-3`}
            >
              <div className="flex items-center justify-between p-2 pb-4">
                <h2 className="text-sm font-semibold">{statusLabel(s)}</h2>
                <span className="rounded-full bg-surface px-2.5 py-1 text-xs">
                  {list.length}
                </span>
              </div>
              <div className="space-y-3">
                {list.map((o) => (
                  <article key={o.id} className={`${panel} p-4`}>
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => onSelect(o.id)}
                        className="min-h-11 font-semibold text-primary"
                      >
                        {o.queue ?? o.id}
                      </button>
                      <span className="text-xs text-muted">{time(o.date)}</span>
                    </div>
                    <p className="text-xs text-muted">
                      {o.name} · {sourceLabel(o.source)}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><PaymentStatus order={o} /><span className="text-xs text-muted">{Math.max(0, Math.floor((Date.now() - new Date(o.date).getTime()) / 60000))} min since received</span></div>
                    <div className="my-4 space-y-4 border-y border-border py-4">
                      {o.items.map((i) => (
                        <div key={i.id}>
                          <p className="text-sm font-semibold">
                            {i.quantity}× {i.name}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-muted">
                            {i.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                    {o.note && (
                      <p className="mb-4 rounded-lg bg-soft p-3 text-xs">
                        {o.note}
                      </p>
                    )}
                    <button
                      onClick={() => onAdvance(o)}
                      disabled={saving || (s === "Ready" && o.payment !== "Paid")}
                      className={`${s === "Ready" ? button : secondary} w-full text-xs`}
                    >
                      {s === "Confirmed"
                        ? "Start preparing"
                        : s === "Preparing"
                          ? "Ready for pickup"
                           : "Review pickup"}
                      <ArrowRight size={14} />
                    </button>
                    {s === "Ready" && o.payment !== "Paid" && (
                      <button
                        className="mt-2 min-h-11 w-full text-xs text-error underline"
                        onClick={() => onSelect(o.id)}
                      >
                        Record payment · pickup blocked
                      </button>
                    )}
                  </article>
                ))}
                {!list.length && (
                  <Empty title="All clear">
                    Orders will appear here when they reach this stage.
                  </Empty>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function EventForm() {
  const { workspace, save } = useWorkspace();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors, isDirty, isValid },
  } = useForm<Event>({
    mode: "onChange",
    resolver: zodResolver(eventSchema),
    defaultValues: {
      ...workspace.event,
      packagingFee: workspace.event.packagingFee ?? 0,
      taxPercent: workspace.event.taxPercent ?? 0,
    },
  });
  const [packagingFee, taxPercent] = useWatch({ control, name: ["packagingFee", "taxPercent"] });
  const chargeFees = (packagingFee ?? 0) > 0 || (taxPercent ?? 0) > 0;
  function switchFees(on: boolean) {
    const options = { shouldDirty: true, shouldValidate: true };
    setValue("packagingFee", on ? 2000 : 0, options);
    setValue("taxPercent", on ? 10 : 0, options);
  }
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <form
        className={`${panel} p-6 md:p-8`}
        onSubmit={handleSubmit(async (event) => {
          try {
            await save({ ...workspace, event });
            reset(event);
            setSaved(true);
            setSaveError("");
          } catch {
            setSaveError(
              "Could not save settings. Browser storage is full or unavailable.",
            );
          }
        })}
      >
        <h2 className="text-lg font-semibold">Make it your event</h2>
        <p className="mt-2 text-sm text-muted">
          Shared bazaar settings. Changes apply to customer ordering.
        </p>
        <p className="mt-2 text-xs text-muted">
          Dates and times use your device timezone:{" "}
          {Intl.DateTimeFormat().resolvedOptions().timeZone}. Event date and
          deadline are optional until announced.
        </p>
        <div className="mt-7 grid gap-5 sm:grid-cols-2">
          {(
            [
              { name: "name", label: "Event name", type: "text" },
              { name: "location", label: "Booth location", type: "text" },
              { name: "date", label: "Event date (optional)", type: "date" },
              {
                name: "deadline",
                label: "Preorder deadline (optional)",
                type: "datetime-local",
              },
              {
                name: "pickup",
                label: "Pickup guidance (optional)",
                type: "text",
              },
            ] as const
          ).map((f) => (
            <label
              key={f.name}
              className={`block text-sm font-semibold ${f.name === "pickup" ? "sm:col-span-2" : ""}`}
            >
              {f.label}
              <input
                {...register(f.name)}
                type={f.type}
                className={`${input} mt-2 font-normal`}
                aria-invalid={!!errors[f.name]}
                aria-describedby={
                  errors[f.name] ? `${f.name}-error` : undefined
                }
              />
              {errors[f.name] && (
                <span
                  id={`${f.name}-error`}
                  className="mt-2 block text-xs text-error"
                >
                  {errors[f.name]?.message}
                </span>
              )}
            </label>
          ))}
          <label className="block text-sm font-semibold sm:col-span-2">
            Sales period
            <select
              {...register("period")}
              className={`${input} mt-2 font-normal`}
            >
           {Object.entries(periodLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <span className="mt-2 block text-xs font-normal leading-relaxed text-muted">
              POS accepts new walk-in orders only while Bazaar open is
              selected.
            </span>
          </label>
          <label className="block text-sm font-semibold">Merchant name<input {...register('merchantName')} maxLength={80} className={`${input} mt-2`} /></label>
          <label className="block text-sm font-semibold">Payment deadline message<input {...register('paymentDeadline')} maxLength={300} className={`${input} mt-2`} /></label>
          <fieldset className="rounded-xl border border-border p-4 sm:col-span-2">
            <legend className="px-1 text-sm font-semibold">Packaging &amp; tax</legend>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                role="switch"
                aria-checked={chargeFees}
                checked={chargeFees}
                onChange={(e) => switchFees(e.target.checked)}
                className="size-5 accent-[#3f4a2c]"
              />
              Add packaging and tax to every order
            </label>
            {chargeFees && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold">
                  Packaging fee (Rp)
                  <input type="number" min={0} step={500} inputMode="numeric" {...register("packagingFee", { valueAsNumber: true })} className={`${input} mt-2 font-normal`} />
                </label>
                <label className="block text-sm font-semibold">
                  Tax (%)
                  <input type="number" min={0} max={100} step={0.5} inputMode="decimal" {...register("taxPercent", { valueAsNumber: true })} className={`${input} mt-2 font-normal`} />
                </label>
              </div>
            )}
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {chargeFees
                ? "Customers see these as separate lines in their bag and receipt."
                : "Off: customers pay the menu price only."}{" "}
              Applies to new orders; existing orders keep their totals.
            </p>
          </fieldset>
          <label className="block text-sm font-semibold sm:col-span-2">QRIS image path or data URL<textarea {...register('qrisImage')} maxLength={850000} className={`${input} mt-2 min-h-24`} /><span className="mt-2 block text-xs font-normal text-muted">Use /images/... shared by both frontends, or a PNG/JPEG/WebP data URL. Payment verification remains manual.</span></label>
        </div>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <button disabled={!isDirty || !isValid} className={button}>
            Save event settings <Check size={16} />
          </button>
          {saveError && (
            <p role="alert" className="text-xs text-error">
              {saveError}
            </p>
          )}
          {saved && !isDirty && (
            <p role="status" className="text-xs text-primary">
              Settings saved to server.
            </p>
          )}
        </div>
      </form>
      <aside className={`${panel} p-6`}>
        <Sprout className="text-primary" size={26} />
        <h2 className="mt-4 font-editorial text-2xl">A thoughtful setup.</h2>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Keep the location and pickup guidance clear. Every order is collected
          at the Delisoy booth.
        </p>
        <div className="mt-5 border-t border-border pt-5 text-xs leading-relaxed text-muted">
          Customer settings refresh automatically. Preorder deadline is checked by server. QRIS/Cash verification remains manual.
        </div>
      </aside>
    </div>
  );
}

function Products() {
  const { workspace, save } = useWorkspace();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CatalogProduct>();
  const [confirmClose, setConfirmClose] = useState(false);
  return (
    <>
      <section className={panel}>
        <div className="flex flex-wrap justify-between gap-4 border-b border-border p-5">
          <div>
            <h2 className="font-semibold">The Delisoy collection</h2>
            <p className="mt-1 text-xs text-muted">
              Availability applies to customer ordering and POS. Existing orders keep their
              original items.
            </p>
          </div>
          <button
            className={button}
            onClick={() => {
              setConfirmClose(false);
              setEditing({
                ...seedCatalog()[0],
                id: crypto.randomUUID(),
                name: "New product",
                shortName: "New product",
                description: "",
                image: undefined,
                imageAlt: "",
              });
            }}
          >
            Add product <Plus size={16} />
          </button>
          <label className="relative">
            <span className="sr-only">Search products</span>
            <Search className="absolute left-3 top-3.5 text-muted" size={16} />
            <input
              className={`${input} pl-10`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a favorite…"
            />
          </label>
        </div>
        <div className="divide-y divide-border">
          {workspace.catalog
            .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
            .map((p) => {
              const available = !workspace.unavailable.includes(p.id);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center gap-4 p-5"
                >
                  <ProductImage product={p} />
                  <div className="min-w-36 flex-1">
                    <h3 className="text-sm font-semibold">{p.name}</h3>
                    <p className="mt-1 text-xs text-muted">{p.category}</p>
                  </div>
                  <p className="mr-3 text-sm font-semibold">{money(p.price)}</p>
                  <button
                    className={secondary}
                    onClick={() => {
                      setConfirmClose(false);
                      setEditing(p);
                    }}
                    aria-label={`Edit ${p.name}`}
                  >
                    Edit product
                  </button>
                  {!p.active && (
                    <span className="text-xs text-muted">Inactive</span>
                  )}
                  <button
                    role="switch"
                    aria-checked={available}
                    aria-label={`${p.name} available`}
                    onClick={() =>
                      void save({
                        ...workspace,
                        unavailable: available
                          ? [...workspace.unavailable, p.id]
                          : workspace.unavailable.filter((id) => id !== p.id),
                      }).catch(error=>window.alert(error instanceof Error?error.message:'Save failed.'))
                    }
                    className={`${secondary} min-w-36 ${available ? "text-primary" : "text-muted"}`}
                  >
                    <span
                      className={`size-2 rounded-full ${available ? "bg-primary" : "bg-muted"}`}
                    />
                    {available ? "Available" : "Sold out"}
                  </button>
                </div>
              );
            })}
        </div>
        {!workspace.catalog.some((p) =>
          p.name.toLowerCase().includes(search.toLowerCase()),
        ) && (
          <Empty title="No matching products">
            Try a different product name.
          </Empty>
        )}
      </section>
      {editing && (
        <Modal title="Product editor" onClose={() => setConfirmClose(true)}>
          <ProductEditor
            key={editing.id}
            product={editing}
            onClose={() => setEditing(undefined)}
            onSave={async (product) => {
              await save({
                ...workspace,
                catalog: workspace.catalog.some((p) => p.id === product.id)
                  ? workspace.catalog.map((p) =>
                      p.id === product.id ? product : p,
                    )
                  : [...workspace.catalog, product],
              });
              setEditing(undefined);
            }}
          />
          {confirmClose && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-border bg-soft p-4"
            >
              <p className="text-sm">
                Close editor and discard unsaved changes?
              </p>
              <div className="mt-3 flex gap-3">
                <button
                  className={secondary}
                  onClick={() => setConfirmClose(false)}
                >
                  Keep editing
                </button>
                <button
                  className={secondary}
                  onClick={() => setEditing(undefined)}
                >
                  Discard changes
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
function ProductImage({
  product,
}: {
  product: Pick<Product, "image" | "name"> & { imageAlt?: string };
}) {
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-soft">
      {product.image ? (
        <Image
          src={product.image}
          alt={product.imageAlt || product.name}
          fill
          sizes="56px"
          className="object-cover"
          unoptimized={product.image.startsWith("data:")}
        />
      ) : (
        <Coffee size={24} className="m-4 text-primary" />
      )}
    </div>
  );
}

function POS({ onNotice }: { onNotice: (message: string) => void }) {
  const { workspace, save } = useWorkspace();
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [product, setProduct] = useState<CatalogProduct>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [mobileCart, setMobileCart] = useState(false);
  const submitting = useRef(false);
  const pendingRequest = useRef<{body:string;key:string}>({body:'',key:crypto.randomUUID()});
  const total = costs(cart, undefined, workspace.event);
  const open = workspace.event.period === "Bazar_Open";
  const catalog = workspace.catalog.filter((p) => p.active);
  function add(line: Line) {
    setCart([...cart, line]);
    setProduct(undefined);
    onNotice(`${line.name} added to bag.`);
  }
  async function place(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setError("");
    if (!open) {
      setError(
        "Set the sales period to Bazaar open before creating a walk-in order.",
      );
      return;
    }
    if (!cart.length || name.trim().length < 2) {
      setError(
        "Add at least one item and enter a customer name (2–80 characters).",
      );
      return;
    }
    if (
      phone &&
      (!/^\+?[\d\s()-]{8,20}$/.test(phone) ||
        phone.replace(/\D/g, "").length < 8)
    ) {
      setError(
        "Enter a valid phone number or leave it blank for walk-in orders.",
      );
      return;
    }
    if (
      cart.some(
        (i) =>
          workspace.unavailable.includes(i.productId) ||
          !catalog.some((p) => p.id === i.productId),
      )
    ) {
      setError(
        "An item in this bag is sold out. Remove it before creating the order.",
      );
      return;
    }
    submitting.current = true;
    try {
      const body=JSON.stringify({cart,name:name.trim(),phone:phone.trim(),note:note.trim()});
      if(pendingRequest.current.body!==body)pendingRequest.current={body,key:crypto.randomUUID()};
      const order: Order = {
        id: `DL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        requestKey: pendingRequest.current.key,
        name: name.trim(),
        phone: phone.trim(),
        source: "Cashier",
        status: "Confirmed",
        payment: "Unpaid",
        method: "QRIS",
        date: new Date().toISOString(),
        items: cart,
        note: note.trim(),
      };
      await save({
        ...workspace,
        orders: [order, ...workspace.orders],
        audit: [
          {
            id: crypto.randomUUID(),
            text: `${order.id} created at point of sale.`,
            date: order.date,
          },
          ...workspace.audit,
        ].slice(0, 60),
      });
      setCart([]);
      setName("");
      setPhone("");
      setNote("");
      pendingRequest.current={body:'',key:crypto.randomUUID()};
      onNotice(`${order.id} created. Open Orders to record payment.`);
    } catch {
      setError("Could not save this order. Your bag has been kept.");
    } finally {
      submitting.current = false;
    }
  }
  return (
    <>
      {!open && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e9dfc5] bg-[#f6efdd] p-4 text-sm text-[#70551c]">
          <span>
            Walk-in orders are paused. Open the bazaar to begin selling.
          </span>
          <Link
            href="/event"
            className="inline-flex min-h-11 items-center gap-2 font-semibold"
          >
            Event settings <ArrowRight size={16} />
          </Link>
        </div>
      )}
      <div className="mb-4 flex gap-2 xl:hidden">
        <button
          className={!mobileCart ? button : secondary}
          onClick={() => setMobileCart(false)}
        >
          Menu
        </button>
        <button
          className={mobileCart ? button : secondary}
          onClick={() => setMobileCart(true)}
        >
          Bag ({cart.reduce((sum, i) => sum + i.quantity, 0)})
        </button>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className={`${mobileCart ? "hidden xl:block" : ""}`}>
          <label className="relative block">
            <span className="sr-only">Search menu</span>
            <Search className="absolute left-4 top-3.5 text-muted" size={18} />
            <input
              className={`${input} pl-11`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="What are we serving today?"
            />
          </label>
          <div className="my-5 flex flex-wrap gap-2">
            {["All", "Soy Milk", "Soy Tea", "Soy Pudding", "Tang Yuan"].map(
              (c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  aria-pressed={c === category}
                  className={c === category ? button : secondary}
                >
                  {c}
                </button>
              ),
            )}
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
            {catalog
              .filter(
                (p) =>
                  (category === "All" || p.category === category) &&
                  p.name.toLowerCase().includes(search.toLowerCase()),
              )
              .map((p) => (
                <button
                  key={p.id}
                  disabled={workspace.unavailable.includes(p.id)}
                  onClick={() => setProduct(p)}
                  className={`${panel} overflow-hidden text-left hover:border-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary`}
                >
                  <div className="relative h-36 bg-soft md:h-44">
                    {p.image ? (
                      <Image
                        src={p.image}
                        alt={p.imageAlt || p.name}
                        unoptimized={p.image.startsWith("data:")}
                        fill
                        sizes="(max-width: 768px) 45vw, 240px"
                        className="object-cover"
                      />
                    ) : (
                      <Coffee
                        size={44}
                        strokeWidth={1}
                        className="absolute inset-0 m-auto text-[#a1aa8b]"
                      />
                    )}
                    {workspace.unavailable.includes(p.id) && (
                      <span className="absolute left-3 top-3 rounded-full bg-surface px-3 py-1 text-xs">
                        Sold out
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <p className="text-[10px] text-muted">{p.category}</p>
                    <h3 className="mt-1 min-h-10 text-sm font-semibold">
                      {p.shortName}
                    </h3>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        {money(p.price)}
                        {p.id === "custom-bowl" ? "+" : ""}
                      </span>
                      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-surface">
                        <Plus size={16} />
                      </span>
                    </div>
                  </div>
                </button>
              ))}
          </div>
          {!catalog.some(
            (p) =>
              (category === "All" || p.category === category) &&
              p.name.toLowerCase().includes(search.toLowerCase()),
          ) && (
            <Empty title="No matches on the menu">
              Try another category or search term.
            </Empty>
          )}
        </section>
        <form
          onSubmit={place}
          className={`${panel} ${!mobileCart ? "hidden xl:block" : ""} p-5 xl:sticky xl:top-6`}
        >
          <div className="flex items-center justify-between border-b border-border pb-4">
            <h2 className="font-semibold">Current bag</h2>
            <ShoppingBag size={20} className="text-muted" />
          </div>
          {!cart.length ? (
            <Empty title="A fresh bag">
              Choose a favorite from the menu to get started.
            </Empty>
          ) : (
            <div className="max-h-80 divide-y divide-border overflow-y-auto">
              {cart.map((i) => (
                <div key={i.id} className="py-4">
                  <div className="flex justify-between gap-3">
                    <h3 className="text-xs font-semibold">{i.name}</h3>
                    <button
                      type="button"
                      onClick={() =>
                        setCart(cart.filter((line) => line.id !== i.id))
                      }
                      className="-mr-2 -mt-3 flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-soft"
                      aria-label={`Remove ${i.name}`}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted">
                    {i.summary}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center rounded-full border border-border">
                      <button
                        type="button"
                        aria-label={`Decrease ${i.name}`}
                        className="flex size-11 items-center justify-center"
                        onClick={() =>
                          setCart(
                            cart.flatMap((line) =>
                              line.id === i.id
                                ? line.quantity > 1
                                  ? [{ ...line, quantity: line.quantity - 1 }]
                                  : []
                                : [line],
                            ),
                          )
                        }
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-5 text-center text-xs">
                        {i.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={i.quantity >= 99}
                        aria-label={`Increase ${i.name}`}
                        className="flex size-11 items-center justify-center disabled:opacity-30"
                        onClick={() =>
                          setCart(
                            cart.map((line) =>
                              line.id === i.id
                                ? { ...line, quantity: line.quantity + 1 }
                                : line,
                            ),
                          )
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <span className="text-xs font-semibold">
                      {money(i.price * i.quantity)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-3 border-t border-border pt-4">
            <label className="block text-xs font-semibold">
              Customer name
              <input
                required
                minLength={2}
                maxLength={80}
                className={`${input} mt-2`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Who is this order for?"
                autoComplete="name"
              />
            </label>
            <label className="block text-xs font-semibold">
              Phone{" "}
              <span className="font-normal text-muted">
                (optional for walk-ins)
              </span>
              <input
                type="tel"
                maxLength={20}
                className={`${input} mt-2`}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
              />
            </label>
            <label className="block text-xs font-semibold">
              Order note{" "}
              <span className="font-normal text-muted">(optional)</span>
              <textarea
                maxLength={200}
                className={`${input} mt-2 py-3`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
            </label>
          </div>
          <div className="mt-5 space-y-2 border-t border-border pt-4 text-xs text-muted">
            {[
              ["Subtotal", total.subtotal],
              ["Packaging", total.packaging],
              ["Tax (10%)", total.tax],
            ].map(([label, amount]) => (
              <p className="flex justify-between" key={label}>
                <span>{label}</span>
                <span>{money(Number(amount))}</span>
              </p>
            ))}
            <p className="flex justify-between pt-2 text-base font-semibold text-foreground">
              <span>Total</span>
              <span>{money(total.total)}</span>
            </p>
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-muted">
            Server validates final pricing. Payment is recorded
            separately after creating an order.
          </p>
          {error && (
            <p role="alert" className="mt-4 text-xs text-error">
              {error}
            </p>
          )}
          <button
            disabled={!cart.length || !open}
            className={`${button} mt-5 w-full`}
          >
            Create order <ArrowRight size={16} />
          </button>
        </form>
      </div>
      {product && (
        <Customize
          product={product}
          onClose={() => setProduct(undefined)}
          onAdd={add}
        />
      )}
    </>
  );
}

function Customize({
  product,
  onClose,
  onAdd,
}: {
  product: CatalogProduct;
  onClose: () => void;
  onAdd: (line: Line) => void;
}) {
  const bowl = product.id === "custom-bowl";
  const customizable = !!product.customization.temperature;
  const [base, setBase] = useState(
    product.customization.defaultBase ??
      product.customization.bases[0]?.id ??
      "",
  );
  const [broth, setBroth] = useState("classic");
  const [temperature, setTemperature] = useState(
    product.customization.temperature ?? "Cold",
  );
  const [sweetness, setSweetness] = useState(
    String(product.defaultSugar ?? ""),
  );
  const [ice, setIce] = useState(product.defaultIce ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const choices = product.customization.toppings;
  const baseChoice = product.customization.bases.find((b) => b.id === base);
  const brothChoice = broths.find((b) => b.id === broth);
  const price =
    (bowl
      ? (baseChoice?.price ?? 0)
      : product.price + (baseChoice?.price ?? 0)) +
    (bowl ? (brothChoice?.price ?? 0) : 0) +
    choices
      .filter((t) => selected.includes(t.id))
      .reduce((s, t) => s + t.price, 0);
  return (
    <Modal title="Make it their own" onClose={onClose}>
      <div className="flex items-center gap-4">
        <ProductImage product={product} />
        <div>
          <h3 className="font-editorial text-2xl">{product.name}</h3>
          <p className="mt-1 text-sm text-muted">{money(price)}</p>
        </div>
      </div>
      <form
        className="mt-6 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const summary =
            [
              baseChoice?.name,
              bowl ? brothChoice?.name : "",
              customizable ? temperature : "",
              product.sugarLevels.length ? `${sweetness}% sweetness` : "",
              temperature === "Cold" && product.iceLevels.length ? ice : "",
              ...choices
                .filter((t) => selected.includes(t.id))
                .map((t) => t.name),
              note.trim(),
            ]
              .filter(Boolean)
              .join(" · ") || product.description;
          onAdd({
            id: crypto.randomUUID(),
            productId: product.id,
            name: product.name,
            summary,
            price,
            quantity: 1,
            selection: {kind:bowl?'bowl':'product',baseId:base||undefined,brothId:bowl?broth:undefined,temperature:customizable?temperature:undefined,sweetness:product.sugarLevels.length?Number(sweetness):undefined,ice:temperature==='Cold'&&product.iceLevels.length?ice:undefined,toppings:selected,note:note.trim()},
          });
        }}
      >
        {!!product.customization.bases.length && (
          <label className="block text-sm font-semibold">
            {bowl ? "Bowl base" : "Base"}
            <select
              className={`${input} mt-2 font-normal`}
              value={base}
              onChange={(e) => setBase(e.target.value)}
            >
              {product.customization.bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {money(b.price)}
                </option>
              ))}
            </select>
          </label>
        )}
        {bowl && (
          <label className="block text-sm font-semibold">
            Broth
            <select
              className={`${input} mt-2 font-normal`}
              value={broth}
              onChange={(e) => setBroth(e.target.value)}
            >
              {broths.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · {money(b.price)}
                </option>
              ))}
            </select>
          </label>
        )}
        {customizable && (
          <OptionChips
            label="Temperature"
            options={product.temperatures ?? ["Cold", "Warm"]}
            selected={[temperature]}
            onSelect={setTemperature}
          />
        )}
        {product.sugarLevels.length > 0 && (
          <OptionChips
            label="Sugar level"
            options={product.sugarLevels}
            selected={[Number(sweetness)]}
            onSelect={(value) => setSweetness(String(value))}
          />
        )}
        {customizable &&
          temperature === "Cold" &&
          product.iceLevels.length > 0 && (
            <OptionChips
              label="Ice level"
              options={product.iceLevels}
              selected={[ice]}
              onSelect={setIce}
            />
          )}
        {!!choices.length && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">
              Toppings{" "}
              <span className="font-normal text-muted">
                · {selected.length} of {product.maxToppings} selected
              </span>
            </legend>
            {choices.map((t) => (
              <label
                key={t.id}
                className="flex min-h-11 items-center justify-between gap-3 border-b border-border py-2 text-xs"
              >
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={selected.includes(t.id)}
                    disabled={
                      selected.length >= product.maxToppings &&
                      !selected.includes(t.id)
                    }
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, t.id]
                          : selected.filter((id) => id !== t.id),
                      )
                    }
                  />
                  {t.name}
                </span>
                <span className="shrink-0 text-muted">+{money(t.price)}</span>
              </label>
            ))}
          </fieldset>
        )}
        <label className="block text-sm font-semibold">
          Item note (optional)
          <textarea
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${input} mt-2 py-3 font-normal`}
            rows={2}
          />
        </label>
        <button className={`${button} w-full`}>
          <Plus size={16} />
          Add to bag · {money(price)}
        </button>
      </form>
    </Modal>
  );
}
