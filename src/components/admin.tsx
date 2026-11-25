"use client";

import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesColumnIncreasing,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  Menu,
  Minus,
  Plus,
  Search,
  Settings2,
  ShoppingBag,
  ShoppingBasket,
  Store,
  UtensilsCrossed,
  Wallet,
  X,
  MessageCircle,
} from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { zodResolver } from "@hookform/resolvers/zod";
import { products } from "@/data/products";
import { needsFillingReview, newProduct, randomFillingNotice, type CatalogProduct } from '@/lib/catalog';
import { ProductEditor } from "./product-editor";
import { OptionChips } from "./option-chips";
import { SidebarAccount } from "./auth-gate";
import type { Product } from "@/types/shop";
import { fetchOrder, useWorkspace } from "@/lib/store";
import { paymentState } from '@/lib/orders';
import { Orders, OrdersLoading } from './orders';
import { Analytics } from './analytics';
import { Modal } from './modal';
import { OrderCorrection } from './order-correction';
import orderStyles from './orders.module.css';
import posStyles from './pos.module.css';
import {
  costs,
  salesSettingsSchema,
  type SalesSettings,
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
  { href: "/analytics", id: "analytics", label: "Sales & Preparation Analytics", icon: ChartNoAxesColumnIncreasing },
  { href: "/products", id: "products", label: "Products", icon: Coffee },
  { href: "/event", id: "event", label: "Event", icon: CalendarDays },
  { href: "/sales", id: "sales", label: "Sales settings", icon: Settings2 },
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
function whatsappLink(order: Order) {
  if (!/^\+?[\d\s()\-]+$/.test(order.phone.trim())) return null;
  const digits = order.phone.replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `62${digits.slice(1)}` : digits.startsWith("8") ? `62${digits}` : digits;
  if (!/^628\d{7,12}$/.test(intl)) return null;
  return `https://wa.me/${intl}`;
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
export function Admin({ screen, orderId, backHref = '/orders', customerOrigin = 'https://delisoy.shop' }: { screen: string; orderId?: string; backHref?: string; customerOrigin?: string }) {
  const isAnalytics = screen === 'analytics';
  const { workspace, ready, storageError, retryWorkspace, updatedAt, refreshing } = useWorkspace({ poll: !isAnalytics });
  const ordersPage = screen === 'orders' && !orderId;
  const documentScroll = ordersPage || isAnalytics;
  const [mobileNav, setMobileNav] = useState(false);
  const [notice, setNotice] = useState("");
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileNav) return;
    const trigger = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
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
      document.body.style.overflow = oldOverflow;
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
  const isPOS = screen === 'pos';
  return (
    <div className={documentScroll ? 'min-h-dvh bg-[#f8f5ee]' : 'fixed inset-0 h-dvh overflow-hidden'}>
      <a
        href="#main"
        className="fixed left-4 top-4 z-50 -translate-y-24 rounded-full bg-primary px-5 py-3 text-surface focus:translate-y-0 print:hidden"
      >
        Skip to content
      </a>
      {mobileNav && (
        <button
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        ref={sidebar}
        id="workspace-navigation"
        aria-label="Staff workspace"
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-[248px] flex-col overflow-hidden border-r border-border bg-cream p-5 transition-transform duration-normal motion-reduce:transition-none lg:visible lg:translate-x-0 print:hidden ${mobileNav ? "visible translate-x-0" : "invisible -translate-x-full"}`}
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
            width={866}
            height={288}
            sizes="185px"
            priority
            className="h-auto w-full"
          />
        </Link>
        <p className="mb-5 ml-3 mt-1 text-xs font-semibold text-muted">
          Staff workspace
        </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-5">
        <nav aria-label="Main navigation" className="space-y-4">
          {[navigation.slice(0, 4), navigation.slice(4)].map((group, i) => (
            <div key={group[0].id} className={i ? 'space-y-0.5 border-t border-border pt-3' : 'space-y-0.5'}>
              <p className="mb-1 px-3 text-xs font-semibold text-muted">{i ? 'Manage booth' : 'Operations'}</p>
              {group.map((n) => (
            <Link
              key={n.id}
              href={n.href}
              aria-current={n.id === screen ? "page" : undefined}
              onClick={() => setMobileNav(false)}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-fast motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${n.id === screen ? "bg-primary font-semibold text-surface" : "text-muted hover:bg-soft hover:text-primary"}`}
            >
              <n.icon size={18} strokeWidth={1.7} aria-hidden="true" className="shrink-0" />
              <span>{n.label}</span>
              {n.id === "orders" && ready && (
                <span
                  className={`ml-auto rounded-md px-2 py-0.5 text-[11px] ${screen === "orders" ? "bg-white/15" : "bg-[#e9e7dc] text-primary"}`}
                >
                  {active.length}
                </span>
              )}
            </Link>
              ))}
            </div>
          ))}
        </nav>
        </div>
        <div className="shrink-0 pt-2"><SidebarAccount /></div>
      </aside>
      <div inert={mobileNav || undefined} className={`min-w-0 lg:pl-[248px] print:pl-0 ${documentScroll ? '' : 'flex h-full flex-col'}`}>
        <header className={`flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-surface px-5 md:px-8 xl:px-10 print:hidden ${ordersPage ? 'min-h-14 py-1.5 lg:hidden' : 'min-h-[76px] py-3'}`}>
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
             {ordersPage ? <Image src="/images/branding/logo.png" alt="Delisoy" width={866} height={288} sizes="104px" className="h-auto w-[104px]" /> : <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <Link href="/" className="hidden rounded text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-ring sm:inline">Workspace</Link>
              <ChevronRight size={14} aria-hidden="true" className="hidden shrink-0 text-muted sm:block" />
              <span aria-current="page" className="truncate font-semibold">{title}</span>
             </nav>}
          </div>
          {(!isAnalytics || ready) && <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold ${["Preorder_Open", "Bazar_Open"].includes(workspace.event.period) ? "bg-sage/25 text-primary" : "bg-soft text-muted"}`}>
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              {periodLabels[workspace.event.period]}
            </span>
          </div>}
        </header>
         <div className={documentScroll ? undefined : 'min-h-0 flex-1 overflow-y-auto overscroll-contain'} id="workspace-content">
         {!documentScroll && !isPOS && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-gold/10 px-5 py-2.5 text-xs text-muted md:px-8 xl:px-10">
          <span>
            <strong>Bazaar workspace</strong>
            <span className="mx-2 opacity-40">/</span>Check the merchant app before recording a QRIS payment
          </span>
          <span className="hidden text-[11px] sm:block">
            {ready?'Workspace loaded':'Workspace loading or unavailable'}
          </span>
         </div>}
        {storageError && !documentScroll && (!isPOS || !ready) && (
          <div
            role="alert"
            className="bg-[#fbe8e5] px-6 py-3 text-sm text-error"
          >
            {storageError}
            {(screen === 'products' || isPOS) && <button type="button" className="ml-3 min-h-11 cursor-pointer font-semibold underline" onClick={() => void retryWorkspace()}>Retry connection</button>}
          </div>
        )}
        <main
          id="main"
          tabIndex={-1}
            className={`mx-auto w-full max-w-[1680px] outline-none print:p-0 ${documentScroll || isPOS ? 'px-3 py-4 sm:px-6 lg:px-8 lg:py-5 xl:px-10' : 'px-5 py-7 md:px-8 xl:px-10 xl:py-9'}`}
         >
           {isAnalytics ? <Suspense fallback={<p role="status">Loading analytics…</p>}><Analytics workspace={workspace} ready={ready} error={storageError} updatedAt={updatedAt} refreshing={refreshing} refresh={() => void retryWorkspace()} /></Suspense> : ordersPage ? <>
             <div className="mb-3.5 flex items-center justify-between gap-3">
               <div className="min-w-0">
                 <h1 className="font-editorial text-[32px] leading-tight text-primary lg:text-[38px]">Orders</h1>
                 {ready && <p className="mt-1 wrap-anywhere text-xs text-muted">{workspace.event.name}<span className="hidden lg:inline"> · {periodLabels[workspace.event.period]}</span></p>}
               </div>
               <button type="button" className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-primary hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50" disabled={!ready} onClick={exportOrders}>
                 <ArrowDownToLine size={16} aria-hidden="true" /> Export CSV
               </button>
             </div>
             {storageError && <div role="alert" className="mb-3 flex flex-wrap items-center gap-x-4 rounded-lg border border-error/30 bg-surface px-4 py-2 text-sm text-error">
               <p>{ready ? 'Could not refresh orders. The list may be out of date.' : 'Could not load orders.'} {storageError}</p>
               <button type="button" onClick={() => void retryWorkspace()} className="min-h-11 cursor-pointer font-semibold underline">Retry connection</button>
             </div>}
             {ready ? <Suspense fallback={<OrdersLoading />}><Orders orders={orders} /></Suspense> : !storageError && <OrdersLoading />}
           </> : orderId ? <OrderDetailPage orderId={orderId} backHref={backHref} customerOrigin={customerOrigin} /> : <>
            <div className={`${isPOS ? 'mb-4' : 'mb-7'} flex flex-wrap items-end justify-between gap-4`}>
            <div>
              <p className="mb-2 text-xs text-muted">
                {screen === "overview"
                  ? "A fresh start, a little soy."
                  : workspace.event.name}
              </p>
              <h1 className="font-editorial text-[32px] leading-tight md:text-[38px]">
                {screen === "overview" ? "Good things are on the menu." : title}
              </h1>
               {!isPOS && <p className="mt-3 text-sm text-muted">
                {
                  {
                    overview:
                      "A little overview of your booth, from first order to final pickup.",
                     event: "Set the pickup location, schedule, and preorder cutoff.",
                     sales: "Manage ordering, QRIS, and fees.",
                    products: "Manage menu items, customization, and ordering availability.",
                  }[screen]
                }
               </p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {screen === 'overview' && (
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
            {!ready ? screen === 'products' || isPOS ? (!storageError && <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">Loading product catalog…</p>) : (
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
                />
              )}
              {screen === "pos" && <POS onNotice={setNotice} />}
              {screen === "event" && <EventForm />}
              {screen === "sales" && <SalesForm />}
               {screen === "products" && <Products />}
             </>
           )}</>}
          {!documentScroll && !isPOS && <footer className="mt-10 flex flex-wrap justify-between gap-2 border-t border-border pt-5 text-[11px] text-muted">
            <span>
              Delisoy staff workspace <span className="mx-2">·</span> Made for a
              smoother bazaar
            </span>
            <span>Small moments. Thoughtfully served.</span>
          </footer>}
        </main>
        </div>
      </div>
      <div aria-live="polite" role="status">
        {notice && <p className="fixed bottom-5 left-5 right-5 z-50 mx-auto max-w-md rounded-xl bg-primary px-5 py-4 text-sm text-surface shadow-lg">{notice}</p>}
      </div>
    </div>
  );
}

function Overview({
  orders,
  event,
  audit,
}: {
  orders: Order[];
  event: Event;
  audit: { id: string; text: string; date: string }[];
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
              compact
            />
          </section>
          <section className={panel}>
            <div className="flex items-center justify-between border-b border-border px-6 py-5">
              <h2 className="text-base font-semibold">
                A smooth path to pickup
              </h2>
              <Link
                 href="/orders"
                className="flex min-h-11 items-center gap-1 text-xs font-semibold"
              >
                 Open order queue <ArrowUpRight size={15} />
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
  filters = '',
  compact = false,
}: {
  orders: Order[];
  filters?: string;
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
          Orders. Open any row to see its details.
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
            <tr key={o.id} className="relative hover:bg-soft/60 focus-within:bg-soft/60">
              <td className="px-5 py-3">
                <Link
                  href={`/orders/${encodeURIComponent(o.id)}${filters ? `?${filters}` : ''}`}
                  className="inline-flex min-h-11 flex-col justify-center text-left after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="font-semibold text-primary">{o.queue ?? o.id}</span>
                  <span className="mt-1 block whitespace-nowrap text-[11px] text-muted">
                    {o.name} <span className="px-1 opacity-50">·</span>{" "}
                    {time(o.date)}
                    {o.queue && <span className="opacity-60"> · {o.id}</span>}
                  </span>
                </Link>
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
function OrderDetailPage({ orderId, backHref, customerOrigin }: { orderId: string; backHref: string; customerOrigin: string }) {
  const path = `/admin/orders/${encodeURIComponent(orderId)}`;
  const query = useQuery({ queryKey: ['admin-order', orderId], queryFn: () => fetchOrder(path), retry: false, refetchOnWindowFocus: false });
  return <div className="mx-auto max-w-6xl">
    <Link href={backHref} className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline focus-visible:outline-2 focus-visible:outline-ring">Back to orders</Link>
    {query.data ? <div className={orderStyles.detail}><OrderDetail key={orderId} order={query.data} path={path} customerOrigin={customerOrigin} /></div> : <>
      <h1 className="font-editorial text-3xl">Order detail</h1>
      {query.isPending ? <p role="status" className="mt-4">Loading order…</p> : <div className="mt-4 space-y-3"><p role="alert">{query.error instanceof ApiError && query.error.status === 404 ? 'Order not found.' : query.error?.message ?? 'Could not load the order.'}</p><button className={secondary} onClick={() => void query.refetch()}>Retry order details</button></div>}
    </>}
  </div>;
}

function OrderDetail({ order, path, customerOrigin }: { order: Order; path: string; customerOrigin: string }) {
  const [cancel, setCancel] = useState(false);
  const [restore, setRestore] = useState(false);
  const [notRefunded, setNotRefunded] = useState(false);
  const [reason, setReason] = useState("");
  const [paymentConfirm, setPaymentConfirm] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const client = useQueryClient();
  const proofUrl = order.paymentProof
    ? `/api/admin/orders/${encodeURIComponent(order.id)}/payment-proof?v=${encodeURIComponent(order.paymentProof.uploadedAt)}`
    : "";
  async function refreshOrder(updated: Order) {
    await client.cancelQueries({ queryKey: ['admin-order', order.id], exact: true });
    client.setQueryData(['admin-order', order.id], updated);
    void client.invalidateQueries({ queryKey: ['workspace'] });
  }
  async function change(suffix: string, body: unknown, message: string, method = 'PATCH') {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setActionError('');
    setNotice('');
    try {
      const updated = await fetchOrder(`${path}/${suffix}`, method, body);
      await refreshOrder(updated);
      setNotice(message);
      return updated;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update the order.');
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const [pickupConfirm, setPickupConfirm] = useState(false);
  const method = order.method;
  const total = costs(order.items,order.costs);
  const next = nextStatus(order.status);
  const whatsapp = whatsappLink(order);
  const orderNumber = order.queue ?? order.id;
  const restoreTarget = order.payment === 'Paid' ? (order.statusBeforeCancellation === 'Preparing' || order.statusBeforeCancellation === 'Ready' ? order.statusBeforeCancellation : 'Confirmed') : order.method === 'Cash' ? 'Confirmed' : 'AwaitingVerification';
  const progress = ['AwaitingVerification', ...stages] as const;
  const openAction = (setOpen: (open: boolean) => void) => { setActionError(''); setOpen(true); };
  async function advance() {
    if (next && await change('status', { status: next }, `Order ${statusLabel(next).toLowerCase()}.`)) setPickupConfirm(false);
  }
  async function reject() {
    const reason = rejectReason.trim();
    const updated = await change('payment-proof/reject', { reason, proofUploadedAt: order.paymentProof?.uploadedAt }, 'Screenshot rejected.', 'POST');
    if (!updated) return;
    setRejecting(false);
    setRejectReason('');
    const href = rejectionMessage(updated.paymentNote ?? reason);
    if (href) {
      try { window.open(href, '_blank', 'noopener,noreferrer'); } catch { /* The saved reason keeps the retry link available. */ }
    }
  }
  function rejectionMessage(reason: string) {
    if (!whatsapp) return null;
    let uploadUrl = `https://delisoy.shop/orders/${encodeURIComponent(order.id)}#pay`;
    try {
      const configured = new URL(customerOrigin);
      if (['https:', 'http:'].includes(configured.protocol)) uploadUrl = new URL(`/orders/${encodeURIComponent(order.id)}#pay`, configured.origin).href;
    } catch { /* Keep the public customer URL if the configured origin is invalid. */ }
    const message = `Halo ${order.name}, kami belum bisa memverifikasi bukti pembayaran QRIS untuk pesanan ${orderNumber}.\n\nAlasan: ${reason}\n\nUnggah ulang bukti di ${uploadUrl}. Jika sudah bayar, tidak perlu membayar lagi. Jika pesan sebagai tamu, buka tautan di browser yang sama dengan saat memesan.`;
    return `${whatsapp}?text=${encodeURIComponent(message)}`;
  }
  const rejectLink = order.paymentNote && rejectionMessage(order.paymentNote);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0 wrap-anywhere">
          <h1 className="font-editorial text-3xl md:text-4xl">Order {orderNumber}</h1>
          {order.queue && <p className="mt-1 text-xs font-medium text-muted">{order.id}</p>}
          <p className="mt-2 text-xs text-muted">
            {sourceLabel(order.source)} ·{" "}
            {new Date(order.date).toLocaleString("en-GB")}
          </p>
        </div>
        <Badge status={order.status} />
      </header>
      <section aria-label="Customer" className="mt-5 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-soft p-4 sm:px-5">
        <div className="min-w-0 wrap-anywhere">
          <h2 className="text-sm font-semibold">{order.name}</h2>
          <p className="mt-1 text-xs text-muted">WhatsApp</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-primary">{order.phone || 'No phone recorded'}</p>
        </div>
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
      </section>
      {order.status !== 'Cancelled' && <ol aria-label="Order progress" className="my-5 grid grid-cols-2 gap-2 sm:grid-cols-5">{progress.map((stage, index) => <li key={stage} aria-current={stage === order.status ? 'step' : undefined} className={`rounded-lg border px-3 py-2.5 text-xs ${stage === order.status ? 'border-primary bg-primary font-semibold text-surface' : index < progress.indexOf(order.status as typeof progress[number]) ? 'border-sage bg-sage/15 text-primary' : 'border-border text-muted'}`}>{statusLabel(stage)}</li>)}</ol>}
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className={`${panel} min-w-0 p-4 xl:col-start-1 xl:row-start-1 sm:p-5`}>
      <h2 className="font-editorial text-xl">Items and total</h2>
      <div className="my-4 divide-y divide-border border-y border-border">
        {order.items.map((item) => (
          <div key={item.id} className="flex gap-3 py-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-soft text-xs font-semibold">
              {item.quantity}×
            </span>
            <div className="min-w-0 flex-1 wrap-anywhere">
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
          ["Tax", total.tax],
          ...(order.costs?.discount ? [["Discount", -order.costs.discount]] : []),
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
       {order.method === 'QRIS' && <OrderCorrection order={order} path={path} disabled={saving}
         onReload={() => client.refetchQueries({ queryKey: ['admin-order', order.id], exact: true }, { throwOnError: true })}
         onSaved={async updated => {
           await refreshOrder(updated);
           setActionError('');
           setNotice('');
           void client.invalidateQueries({ queryKey: ['order-correction', order.id] });
           void client.invalidateQueries({ queryKey: ['finance'] });
         }} />}
      </section>
      <section className={`${panel} order-first min-w-0 p-4 xl:col-start-2 xl:row-start-1 sm:p-5`}>
        <h2 className="mb-3 font-editorial text-xl">Payment and fulfillment</h2>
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
              Screenshot rejected: {order.paymentNote}. Waiting for a new upload.
          </p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted">
          {order.paymentProof && order.payment === "Unpaid"
            ? `Find a QRIS payment of ${money(total.total)} around ${time(order.paymentProof.uploadedAt)} in the merchant app, then confirm.`
             : order.method === 'Cash' ? 'Legacy cash order.' : 'Only confirm after matching the payment in the merchant app.'}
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
                    <span className="mb-1 block font-semibold">Reason for rejection</span>
                  <input className={input} value={rejectReason} maxLength={200} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for the customer" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button className={button} disabled={saving || rejectReason.trim().length < 2} onClick={() => void reject()}>
                    {saving ? "Saving…" : "Send back to customer"}
                  </button>
                  <button className={secondary} disabled={saving} onClick={() => { setRejecting(false); setActionError(''); }}>Back</button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className={button}
                  disabled={saving}
                    onClick={() => void change('payment', { method: 'QRIS', proofUploadedAt: order.paymentProof?.uploadedAt }, 'QRIS verified and marked received.')}
                >
                   <Check size={16} /> Verify payment &amp; mark received
                </button>
                <button className={secondary} disabled={saving} onClick={() => openAction(setRejecting)}>Reject screenshot</button>
              </div>
            )
           ) : order.method === 'Cash' ? (
            <>
            {paymentConfirm ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs">
                  Confirm you checked receipt of {money(total.total)}. Method:{" "}
                  {method}. This is a manual record, not automatic verification.
                </p>
                <button
                  className={button}
                  disabled={saving}
                  onClick={async () => { if (await change('payment', { method }, 'Cash payment recorded.')) setPaymentConfirm(false); }}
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
           ) : <p className="mt-3 text-xs text-muted">No proof on file. Ask the customer for a screenshot or cancel if payment failed.</p>
        )}
        {rejectLink && !order.paymentProof && order.status !== 'Cancelled' && order.payment === 'Unpaid' && <p className="mt-3 text-sm">The message is ready. Send it in WhatsApp. <a href={rejectLink} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline">Open WhatsApp</a></p>}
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
              disabled={saving || order.payment !== "Paid"}
             onClick={() => next === 'Completed' ? openAction(setPickupConfirm) : void advance()}
          >
             {saving ? 'Saving…' : next === 'Completed' ? 'Review pickup' : next === 'Preparing' ? 'Start preparing' : 'Mark ready for pickup'} <ArrowRight size={16} />
          </button>
        )}
        {!["Completed", "Cancelled"].includes(order.status) && (
           <button disabled={saving} className={`${secondary} text-error`} onClick={() => { setReason(''); openAction(setCancel); }}>
            Cancel order
          </button>
         )}
         {order.status === 'Cancelled' && <button disabled={saving} className={button} onClick={() => { setNotRefunded(false); openAction(setRestore); }}>Restore order</button>}
      </div>
      {pickupConfirm && next === 'Completed' && order.payment === 'Paid' && <section className="mt-5 rounded-xl border border-sage bg-sage/15 p-4" aria-label="Confirm pickup">
        <h3 className="text-sm font-semibold">Hand over {order.queue ?? order.id} to {order.name}</h3>
        <p className="mt-2 text-sm leading-6">Check the order number and all {order.items.reduce((sum, item) => sum + item.quantity, 0)} items before confirming. Payment recorded: {money(total.total)} · {order.method}.</p>
         <div className="mt-4 flex flex-wrap gap-2"><button disabled={saving} className={button} onClick={() => void advance()}>{saving ? 'Saving…' : 'Confirm pickup'}</button><button disabled={saving} className={secondary} onClick={() => setPickupConfirm(false)}>Back</button></div>
      </section>}
      {next === "Completed" && order.payment !== "Paid" && (
        <p className="mt-3 text-xs text-error">
          Record payment before handing over this order.
        </p>
      )}
       {!cancel && !restore && actionError && <p role="alert" className="mt-3 text-sm text-error">{actionError}</p>}
       {notice && <p role="status" className="mt-3 text-sm font-semibold text-primary">{notice}</p>}
      </section>
      </div>
       {cancel && <Modal title={`Cancel order ${orderNumber}?`} busy={saving} onClose={() => setCancel(false)}>
         <form
           className="space-y-4"
           onSubmit={async (e) => {
             e.preventDefault();
             if (reason.trim().length < 3) return;
             if (await change('status', { status: 'Cancelled', cancellationReason: reason.trim(), expectedStatus: order.status }, 'Order cancelled.')) setCancel(false);
           }}
         >
           <p className="text-sm">Cancel the order for <strong>{order.name}</strong>? The customer will see the reason.</p>
          <label className="block text-sm font-semibold">
            Reason for cancellation
            <textarea
              required
              minLength={3}
              maxLength={200}
              className={`${input} mt-2 py-3`}
               value={reason}
               disabled={saving}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
           {order.payment === 'Paid' && <p className="text-sm text-muted">
             This does not refund a payment. Refunds must be handled separately.
           </p>}
           {actionError && <p role="alert" className="text-sm text-error">{actionError}</p>}
           <div className="flex flex-wrap gap-2">
             <button type="button" autoFocus disabled={saving} className={secondary} onClick={() => setCancel(false)}>Keep order</button>
             <button disabled={saving || reason.trim().length < 3} className={`${button} bg-error hover:bg-[#862521]`}>{saving ? 'Cancelling…' : 'Confirm cancellation'}</button>
           </div>
         </form>
       </Modal>}
       {restore && <Modal title={`Restore order ${orderNumber}?`} busy={saving} onClose={() => setRestore(false)}>
         <form className="space-y-4" onSubmit={async (event) => {
           event.preventDefault();
           if (await change('status', { action: 'restore', paymentNotRefunded: notRefunded }, 'Order restored.')) setRestore(false);
         }}>
           <p className="text-sm">Move the order for <strong>{order.name}</strong> back to <strong>{statusLabel(restoreTarget)}</strong>. The order number, items and total stay the same.</p>
           {order.payment === 'Paid' && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" required checked={notRefunded} disabled={saving} onChange={e => setNotRefunded(e.target.checked)} />I confirm this payment has not been refunded.</label>}
           {actionError && <p role="alert" className="text-sm text-error">{actionError}</p>}
           <div className="flex flex-wrap gap-2">
             <button type="button" autoFocus disabled={saving} className={secondary} onClick={() => setRestore(false)}>Keep cancelled</button>
             <button disabled={saving || (order.payment === 'Paid' && !notRefunded)} className={button}>{saving ? 'Restoring…' : 'Confirm restore'}</button>
           </div>
         </form>
       </Modal>}
    </>
  );
}

function EventForm() {
  const { workspace: { event }, saveEventDetails } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const times = event.pickup.match(/^(\d{2})[:.](\d{2})\s*[–-]\s*(\d{2})[:.](\d{2})\s*WIB$/i);
  const deadlineWib = event.deadline ? new Date(Date.parse(event.deadline) + 7 * 3600000).toISOString().slice(0, 16) : '';

  return <div className="max-w-3xl">
    <form key={JSON.stringify([event.name, event.location, event.date, event.pickup, event.deadline])} className={`${panel} space-y-5 p-5 sm:p-7`} onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      const data = new FormData(e.currentTarget);
      const value = (field: string) => String(data.get(field) ?? '').trim();
      const schedule = { name: value('name'), location: value('location'), date: value('date'), start: value('start'), end: value('end'), deadline: value('deadline') };
      if (schedule.start >= schedule.end) { setFeedback({ text: 'Pickup end time must be after start time.', error: true }); return; }
      if (schedule.deadline && schedule.deadline > `${schedule.date}T${schedule.start}`) {
        setFeedback({ text: 'Preorder must close on or before pickup starts.', error: true }); return;
      }
      setBusy(true);
      setFeedback(undefined);
      try { await saveEventDetails(schedule); setFeedback({ text: 'Event details saved.' }); }
      catch (error) { setFeedback({ text: error instanceof Error ? error.message : 'Could not save event details.', error: true }); }
      finally { setBusy(false); }
    }}>
      <h2 className="text-lg font-semibold">Event details</h2>
      <label className="block text-sm font-semibold">Event name<input name="name" required minLength={2} maxLength={80} defaultValue={event.name} className={`${input} mt-2`} /></label>
      <label className="block text-sm font-semibold">Pickup location<input name="location" required minLength={2} maxLength={160} defaultValue={event.location} className={`${input} mt-2`} /><span className="mt-2 block text-xs font-normal text-muted">Include the building, entrance, or booth number so customers can find you.</span></label>
      <label className="block text-sm font-semibold">Pickup date<input name="date" type="date" required defaultValue={event.date} className={`${input} mt-2`} /></label>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Pickup time (WIB)</legend>
        <label className="block text-sm">Start time<input name="start" type="time" required defaultValue={times ? `${times[1]}:${times[2]}` : ''} className={`${input} mt-2`} /></label>
        <label className="block text-sm">End time<input name="end" type="time" required defaultValue={times ? `${times[3]}:${times[4]}` : ''} className={`${input} mt-2`} /></label>
      </fieldset>
      <label className="block border-t border-border pt-4 text-sm font-semibold">Preorder closes (WIB)<input name="deadline" type="datetime-local" defaultValue={deadlineWib} className={`${input} mt-2`} /><span className="mt-2 block text-xs font-normal text-muted">Optional. Without a cutoff time, preorders close when staff change the sales period.</span></label>
      <button className={`${button} cursor-pointer`} disabled={busy}>{busy ? 'Saving…' : 'Save event details'}</button>
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-error' : 'text-sm text-primary'}>{feedback.text}</p>}
    </form>
  </div>;
}

function SalesForm() {
  const { workspace, saveSalesSettings } = useWorkspace();
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { isDirty, isValid, isSubmitting },
  } = useForm<SalesSettings>({
    mode: "onChange",
    resolver: zodResolver(salesSettingsSchema),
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
    <div className="max-w-3xl">
      <form
        className={`${panel} p-6 md:p-8`}
        onSubmit={handleSubmit(async (settings) => {
          try {
            await saveSalesSettings(settings);
            reset(settings);
            setSaved(true);
            setSaveError("");
          } catch (error) {
            setSaveError(error instanceof Error ? error.message : 'Could not save settings.');
          }
        })}
      >
        <h2 className="text-lg font-semibold">Ordering and payment</h2>
        <div className="mt-7 grid gap-5 sm:grid-cols-2">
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
          <button disabled={!isDirty || !isValid || isSubmitting} className={button}>
            {isSubmitting ? 'Saving…' : 'Save sales settings'} <Check size={16} />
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
    </div>
  );
}

function Products() {
  const { workspace, saveProduct, setAvailability } = useWorkspace();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ product: CatalogProduct; isNew: boolean }>();
  const [pending, setPending] = useState<string>();
  const [stockError, setStockError] = useState('');
  const [feedback, setFeedback] = useState('');
  const match = search.trim().toLowerCase();
  const results = workspace.catalog.filter(p => `${p.name} ${p.category}`.toLowerCase().includes(match));
  const row = 'grid items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4 md:grid-cols-[minmax(11rem,2.3fr)_minmax(5rem,1fr)_minmax(4rem,.7fr)_minmax(7rem,1fr)_3.1rem]';
  const control = 'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-border px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none';
  return (
    <>
      <section aria-label="Product catalog" className="min-w-0 rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-end gap-3 rounded-t-xl border-b border-border bg-cream/45 p-3 sm:p-4">
          <label className="min-w-0 flex-1 basis-36 text-xs font-semibold text-muted">
            Search products
            <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-3 top-3.5 text-muted" size={16} aria-hidden="true" />
            <input
              className="min-h-11 w-full rounded-lg border border-[#8b9080] bg-surface pl-9 pr-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              type="search" name="product-search" autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or category…"
            />
            </span>
          </label>
          <button type="button" className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-surface transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none" onClick={event => { event.currentTarget.focus(); setEditing({ product: newProduct(), isNew: true }); }}><Plus size={16} aria-hidden="true" /> Add product</button>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-border px-3 py-2 text-xs text-muted sm:px-4">
          <p role="status">{results.length} of {workspace.catalog.length} products</p>
          <p>Inactive hides a product. Sold out pauses ordering.</p>
        </div>
        <div aria-live="polite">{feedback && <p className="border-b border-border bg-sage/20 px-4 py-2 text-sm text-primary">{feedback}</p>}</div>
        {stockError && <p role="alert" className="px-5 py-3 text-sm text-error">{stockError}</p>}
        {results.length > 0 && <div aria-hidden="true" className={`${row} hidden border-b border-border bg-cream/60 text-xs font-semibold text-muted md:grid`}><span>Product</span><span className="text-right">Price</span><span>Visibility</span><span>Availability</span><span>Edit</span></div>}
        <ul className="divide-y divide-border" aria-label="Products">
          {results.map((p) => {
              const available = !workspace.unavailable.includes(p.id);
              return (
                <li
                  key={p.id}
                  className={`${row} grid-cols-[minmax(0,1fr)_auto_auto] hover:bg-cream/40 focus-within:bg-cream/40`}
                >
                  <div className="col-span-2 flex min-w-0 items-center gap-2.5 md:col-span-1">
                    <ProductImage product={p} compact />
                    <div className="min-w-0 wrap-anywhere"><h3 className="text-sm font-semibold text-primary">{p.name}</h3><p className="mt-0.5 text-xs text-muted">{p.category}</p></div>
                  </div>
                  <p className="max-w-26 justify-self-end text-right text-xs font-semibold tabular-nums sm:max-w-none sm:text-sm">{p.id === 'custom-bowl' ? 'Priced by selection' : money(p.price)}</p>
                  <span className={`justify-self-start rounded-md px-2 py-1 text-xs font-semibold ${p.active ? 'bg-sage/25 text-primary' : 'bg-soft text-muted'}`}>{p.active ? 'Active' : 'Inactive'}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={available}
                    aria-label={`${p.name} available`}
                    disabled={!!pending}
                    onClick={async () => {
                      setPending(p.id);
                      setStockError('');
                      setFeedback('');
                      try { await setAvailability(p.id, !available); setFeedback(`${p.name} marked ${available ? 'sold out' : 'available'}.`); }
                      catch (error) { setStockError(error instanceof Error ? error.message : 'Could not save availability.'); }
                      finally { setPending(undefined); }
                    }}
                    className={`${control} gap-1.5 justify-self-start whitespace-nowrap`}
                  >
                    <span aria-hidden="true" className={`flex h-3.5 w-6 shrink-0 items-center rounded-full p-0.5 ${available ? 'justify-end bg-primary' : 'bg-[#74796b]'}`}><span className="size-2.5 rounded-full bg-surface" /></span>
                    {pending === p.id ? 'Saving…' : available ? "Available" : "Sold out"}
                  </button>
                  <button type="button" className={control} aria-label={`Edit ${p.name}`} onClick={event => { event.currentTarget.focus(); setEditing({ product: p, isNew: false }); }}>Edit</button>
                </li>
              );
            })}
        </ul>
        {!results.length && (
          <Empty title={match ? 'No matching products' : 'No products yet'}>
            {match ? 'Try another name or category.' : 'Use Add product to start your catalog.'}
          </Empty>
        )}
      </section>
      {editing && (
        <ProductEditor key={editing.product.id} product={editing.product} isNew={editing.isNew}
          available={!workspace.unavailable.includes(editing.product.id)} onClose={() => setEditing(undefined)}
          onSave={async product => {
            await saveProduct(product, editing.isNew);
            setFeedback(`${product.name} ${editing.isNew ? 'added' : 'saved'}.`);
            setEditing(undefined);
          }} />
      )}
    </>
  );
}
function ProductImage({
  product,
  compact = false,
}: {
  product: Pick<Product, "image" | "name"> & { imageAlt?: string };
  compact?: boolean;
}) {
  return (
    <div className={`relative grid shrink-0 place-items-center overflow-hidden bg-soft ${compact ? 'size-10 rounded-lg sm:size-12' : 'size-14 rounded-xl'}`}>
      {product.image ? (
        <Image
          src={product.image}
          alt={compact ? '' : product.imageAlt || product.name}
          fill
          sizes={compact ? '48px' : '56px'}
          className="object-cover"
          unoptimized={product.image.startsWith("data:") || product.image.startsWith('/api/catalog-images/')}
        />
      ) : (
        <Coffee size={21} className="text-primary" aria-hidden="true" />
      )}
    </div>
  );
}

function POS({ onNotice }: { onNotice: (message: string) => void }) {
  const { workspace, createWalkIn, storageError, retryWorkspace } = useWorkspace();
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Line[]>([]);
  const [product, setProduct] = useState<CatalogProduct>();
  const [editing, setEditing] = useState<Line>();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [mobileCart, setMobileCart] = useState(false);
  const [verifiedOrder, setVerifiedOrder] = useState<string>();
  const [failedQrisImage, setFailedQrisImage] = useState<string>();
  const [placing, setPlacing] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [checkingCustomer, setCheckingCustomer] = useState(false);
  const [created, setCreated] = useState<Order>();
  const cartForm = useRef<HTMLFormElement>(null);
  const hasDraft = !!(cart.length || name || phone || note);
  useEffect(() => {
    if (!hasDraft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDraft]);
  const [compact, setCompact] = useState(true);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 740px) and (max-width: 1023px), (min-width: 1180px)');
    const sync = () => setCompact(!media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const submitting = useRef(false);
  const pendingRequest = useRef<{body:string;key:string;total?:number}>({body:'',key:crypto.randomUUID()});
  const total = costs(cart, undefined, workspace.event);
  const paymentFingerprint = JSON.stringify([total.total, cart, name, phone, note, workspace.event.qrisImage, workspace.event.merchantName, workspace.event.period]);
  const verified = verifiedOrder === paymentFingerprint;
  if (verifiedOrder && !verified && !unconfirmed && !placing) setVerifiedOrder(undefined);
  const open = workspace.event.period === "Bazar_Open";
  const catalog = workspace.catalog.filter((p) => p.active && p.id !== 'custom-bowl');
  const categories = ['All', ...new Set(catalog.map(p => p.category))];
  const activeCategory = categories.includes(category) ? category : 'All';
  const results = catalog.filter(p => (activeCategory === 'All' || p.category === activeCategory) && `${p.name} ${p.shortName}`.toLowerCase().includes(search.trim().toLowerCase()));
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  const canAdd = !unconfirmed && cart.length < 50;
  const unavailable = cart.some(line => workspace.unavailable.includes(line.productId) || !catalog.some(p => p.id === line.productId));
  const needsReview = (line: Line) => needsFillingReview(catalog.find(p => p.id === line.productId), line.selection as PosSelection | undefined);
  const qrisImage = workspace.event.qrisImage;
  const payable = !!(open && cart.length && total.total > 0 && total.total <= 2147483647 && qrisImage && !storageError && !unavailable && !cart.some(needsReview));
  const nameError = name.trim().length < 2 ? 'Enter a customer name (at least 2 characters).' : '';
  const phoneError = !/^\+?[\d\s()-]+$/.test(phone.trim()) || !/^(?:0|62)?8\d{7,12}$/.test(phone.replace(/\D/g, '')) ? 'Enter a valid Indonesian WhatsApp number.' : '';
  function updateCart(update: (lines: Line[]) => Line[]) {
    if (submitting.current || unconfirmed) return;
    setCart(update);
    setVerifiedOrder(undefined);
    setCreated(undefined);
    setError('');
  }
  function add(line: Line) {
    if ((!editing && !canAdd) || !catalog.some(p => p.id === line.productId) || workspace.unavailable.includes(line.productId)) return;
    updateCart(lines => editing ? lines.map(current => current.id === editing.id ? line : current) : [...lines, line]);
    setProduct(undefined);
    setEditing(undefined);
    onNotice(`${line.name} ${editing ? 'updated' : 'added to order'}.`);
  }
  async function place(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setError("");
    if (!unconfirmed && (!payable || !verified)) return;
    if (nameError || phoneError) {
      setCheckingCustomer(true);
      cartForm.current?.querySelector<HTMLInputElement>(nameError ? '#pos-name' : '#pos-phone')?.focus();
      return;
    }
    submitting.current = true;
    setPlacing(true);
    try {
      const requestTotal = unconfirmed ? pendingRequest.current.total! : total.total;
      const body=JSON.stringify({cart,name:name.trim(),phone:phone.trim(),note:note.trim(),verifiedTotal:requestTotal});
      if(pendingRequest.current.body!==body)pendingRequest.current={body,key:crypto.randomUUID(),total:requestTotal};
      const order: Order = {
        id: `DL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        requestKey: pendingRequest.current.key,
        name: name.trim(),
        phone: phone.trim(),
        source: "Cashier",
        status: "Confirmed",
        payment: "Paid",
        method: "QRIS",
        date: new Date().toISOString(),
        items: cart,
        costs: { ...total, total: requestTotal, discount: 0, delivery: 0 },
        note: note.trim(),
      };
      setCreated(await createWalkIn(order));
      setUnconfirmed(false);
      setCart([]);
      setVerifiedOrder(undefined);
      setName("");
      setPhone("");
      setNote("");
      setCheckingCustomer(false);
      pendingRequest.current={body:'',key:crypto.randomUUID()};
    } catch (error) {
      const uncertain = !(error instanceof ApiError) || error.status >= 500;
      setUnconfirmed(uncertain);
      if (!uncertain) setVerifiedOrder(undefined);
      setError(uncertain ? 'Order not confirmed. Retry this same submission before starting another.' : error.message);
    } finally {
      submitting.current = false;
      setPlacing(false);
    }
  }
  const orderForm = (
        <form ref={cartForm} id="pos-order-form" noValidate
          onSubmit={place}
          className={posStyles.orderForm}
        >
          <fieldset disabled={placing || unconfirmed} className="min-w-0 space-y-4">
          <div className={posStyles.customer}>
            <label>Customer name<input id="pos-name" name="name" required maxLength={80} value={name} onBlur={() => { if (name) setCheckingCustomer(true); }} onChange={e => { setName(e.target.value); setVerifiedOrder(undefined); }} autoComplete="off" aria-invalid={checkingCustomer && !!nameError} aria-describedby={checkingCustomer && nameError ? 'pos-name-error' : undefined} placeholder="Full name" />{checkingCustomer && nameError && <span id="pos-name-error" role="alert">{nameError}</span>}</label>
            <label>WhatsApp number<input id="pos-phone" name="phone" required type="tel" maxLength={32} value={phone} onBlur={() => { if (phone) setCheckingCustomer(true); }} onChange={e => { setPhone(e.target.value); setVerifiedOrder(undefined); }} autoComplete="off" aria-invalid={checkingCustomer && !!phoneError} aria-describedby={checkingCustomer && phoneError ? 'pos-phone-error' : undefined} placeholder="08… or +62…" />{checkingCustomer && phoneError && <span id="pos-phone-error" role="alert">{phoneError}</span>}</label>
            <details className="col-span-full"><summary className={posStyles.note}>Order note{note && ' · added'}</summary><label className="block"><span className="sr-only">Order note</span><textarea name="note" maxLength={200} rows={2} value={note} onChange={e => { setNote(e.target.value); setVerifiedOrder(undefined); }} /></label></details>
          </div>
          <section aria-label="Order items" className={posStyles.items}>
            {!cart.length ? <p className={posStyles.emptyBag}><ShoppingBag size={20} aria-hidden="true" /> No items yet. Select a product to start.</p> : <ul>
              {cart.map(line => {
                const current = catalog.find(p => p.id === line.productId);
                const soldOut = !current || workspace.unavailable.includes(line.productId);
                return <li key={line.id} className={posStyles.cartLine}>
                  <div className="flex items-baseline justify-between gap-2"><strong className="wrap-anywhere">{line.name}</strong><strong className="shrink-0 tabular-nums">{money(line.price * line.quantity)}</strong></div>
                  <p className="mt-0.5 wrap-anywhere text-xs leading-relaxed text-muted">{line.summary}</p>
                  {soldOut && <p className="mt-1 text-xs font-semibold text-error">No longer available. Remove this item.</p>}
                  {!soldOut && needsReview(line) && <p className="mt-1 text-xs font-semibold text-error">Fillings have changed. Edit this bowl before payment.</p>}
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2"><div className="flex items-center gap-2"><Stepper label={line.name} quantity={line.quantity} min={1} max={99} onChange={quantity => updateCart(lines => lines.map(item => item.id === line.id ? { ...item, quantity } : item))} /><span className="text-xs text-muted tabular-nums">{money(line.price)} each</span></div>
                    <div className="flex items-center gap-1">
                      {current && !soldOut && <button type="button" className={posStyles.textAction} aria-label={`Edit ${line.name}`} onClick={e => { e.currentTarget.focus(); setEditing(line); setProduct(current); }}>Edit</button>}
                      <button type="button" className={posStyles.textAction} aria-label={`Remove ${line.name}`} onClick={() => { updateCart(lines => lines.filter(item => item.id !== line.id)); onNotice(`${line.name} removed.`); cartForm.current?.querySelector<HTMLInputElement>('#pos-name')?.focus({ preventScroll: true }); }}>Remove</button>
                    </div>
                  </div>
                </li>;
              })}
            </ul>}
          </section>
          <dl className={posStyles.breakdown}>
            <div><dt>Subtotal</dt><dd>{money(total.subtotal)}</dd></div>
            <div><dt>Packaging</dt><dd>{money(total.packaging)}</dd></div>
            <div><dt>Tax{workspace.event.taxPercent ? ` (${workspace.event.taxPercent}%)` : ''}</dt><dd>{money(total.tax)}</dd></div>
            <div><dt>Total payable</dt><dd>{cart.length ? money(total.total) : '—'}</dd></div>
          </dl>
          <section aria-label="QRIS payment" className={posStyles.payment}>
            <div className="flex flex-wrap items-center justify-between gap-x-2"><h3 className="text-sm font-semibold">QRIS payment</h3>{qrisImage && <a className={posStyles.textAction} href={qrisImage} download="delisoy-qris">Download QRIS code</a>}</div>
            {payable && !placing && !unconfirmed && qrisImage && (
              <div className="mb-3 text-center">
                {failedQrisImage === qrisImage ? (
                  <p role="status" className="py-2 text-xs text-error">The QRIS image could not load. Check the image in Sales settings or use the booth’s QRIS code.</p>
                ) : (
                  <>
                    <p className="mb-2 text-sm font-semibold text-primary">Scan to pay {money(total.total)}</p>
                    <Image src={qrisImage} alt="QRIS payment code" width={224} height={224} unoptimized
                      className="mx-auto h-auto w-56 max-w-full bg-white p-3"
                      onError={() => setFailedQrisImage(qrisImage)} />
                  </>
                )}
              </div>
            )}
            {payable ? <><p className="text-xs leading-relaxed text-muted">Check the transaction in the merchant app. This records your manual check; it does not verify the transfer.</p><label className={posStyles.paymentCheck}><input type="checkbox" checked={verified} onChange={e => { setVerifiedOrder(e.target.checked ? paymentFingerprint : undefined); setError(''); }} /> I matched {money(total.total)} in the merchant app.</label></> : <p className="text-xs leading-relaxed text-muted">{!workspace.event.qrisImage ? 'Set a QRIS code in Sales settings before taking orders.' : !open ? 'Walk-in orders are paused.' : unavailable ? 'Remove unavailable items before taking payment.' : storageError ? 'Refresh the workspace before taking payment.' : !cart.length ? 'Add an item to see the amount to collect.' : 'This total cannot be collected. Review the items.'}</p>}
          </section>
          </fieldset>
          {!compact && error && <p role="alert" className={posStyles.error}>{error} Your order is still here.</p>}
          {!compact && <button type="submit" disabled={placing || (!unconfirmed && (!payable || !verified))} className={posStyles.submit}>{placing ? 'Creating order…' : unconfirmed ? 'Retry order submission' : 'Create order'}</button>}
        </form>
  );
  return (
    <>
      {!open && (
        <div className={posStyles.paused}>
          <span>
            Walk-in orders are paused. Open the bazaar to begin selling.
          </span>
          <Link
            href="/sales"
            className="inline-flex min-h-11 items-center gap-2 font-semibold"
          >
            Sales settings <ArrowRight size={16} />
          </Link>
        </div>
      )}
      {storageError && <div role="alert" className={posStyles.error}>The catalog or sales settings could not refresh. <button type="button" className={posStyles.textAction} onClick={() => void retryWorkspace()}>Retry connection</button></div>}
      {created && <div role="status" className={posStyles.success}><strong>Order {created.queue ?? created.id} created</strong><Link href={`/orders/${encodeURIComponent(created.id)}`} className={posStyles.textAction}>View order</Link></div>}
      <div className={posStyles.workspace} data-compact={compact}>
        <section aria-labelledby="pos-menu" className="min-w-0">
          <div className={posStyles.menuHead}><h2 id="pos-menu">Menu</h2><span role="status">{results.length} {results.length === 1 ? 'product' : 'products'}</span></div>
          <label className={posStyles.search}>
            <span className="sr-only">Search menu</span>
            <Search className="pointer-events-none absolute left-3 top-3.5 text-muted" size={17} aria-hidden="true" />
            <input
              className="w-full pl-9" type="search" name="menu-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products…"
            />
          </label>
          <div className={posStyles.categories} aria-label="Menu categories" role="group">
            {categories.map(
              (c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  aria-pressed={c === activeCategory}
                  type="button"
                >
                  {c}
                </button>
              ),
            )}
          </div>
          <div className={posStyles.grid}>
            {results.map((p, index) => (
                <button
                  key={p.id}
                  type="button" disabled={placing || !canAdd || workspace.unavailable.includes(p.id)}
                  onClick={e => { e.currentTarget.focus(); setEditing(undefined); setProduct(p); }}
                  className={posStyles.product}
                >
                  <div className={posStyles.productImage}>
                    {p.image ? (
                      <Image
                        src={p.image}
                        alt=""
                        unoptimized={p.image.startsWith("data:") || p.image.startsWith('/api/catalog-images/')}
                        fill
                        loading={index < 2 ? 'eager' : 'lazy'}
                        sizes="160px"
                        className="object-cover"
                      />
                    ) : (
                      <Coffee
                        size={24} aria-hidden="true"
                        strokeWidth={1}
                        className="absolute inset-0 m-auto text-[#a1aa8b]"
                      />
                    )}
                  </div>
                  <span className="min-w-0 self-center"><strong className="block wrap-anywhere">{p.shortName}</strong><span className="mt-1 block text-xs tabular-nums">{money(p.price)}</span>{workspace.unavailable.includes(p.id) && <span className={posStyles.soldOut}>Sold out</span>}</span>
                  {!workspace.unavailable.includes(p.id) && <span className={posStyles.productAdd}><Plus size={16} aria-hidden="true" /></span>}
                </button>
              ))}
          </div>
          {!results.length && <Empty title={catalog.length ? 'No matching products' : 'No active products'}>{catalog.length ? 'Try another category or search term.' : 'Activate products in the catalog to start selling.'}</Empty>}
          {!canAdd && <p role="status" className="mt-3 text-sm text-muted">{unconfirmed ? 'Resolve the pending order before adding products.' : 'This order has reached the 50-line limit.'}</p>}
        </section>
        {!compact && <aside className={posStyles.receipt} aria-label="Current order"><div className={posStyles.orderHead}><h2>Current order</h2><span>{count} {count === 1 ? 'item' : 'items'}</span></div>{orderForm}</aside>}
      </div>
      {compact && <div className={posStyles.dock}><button type="button" className={posStyles.submit} aria-haspopup="dialog" onClick={e => { e.currentTarget.focus(); setMobileCart(true); }}><span>Current order <span className={posStyles.dockCount}>{count}</span></span><span>{cart.length ? money(total.total) : 'View bag'}</span></button></div>}
      {compact && mobileCart && <Modal title="Current order" onClose={() => setMobileCart(false)} wide busy={placing} cancelLabel="Back to menu"
        footerStatus={error ? <span role="alert" className="text-error">{error} Your order is still here.</span> : created ? <span role="status">Order {created.queue ?? created.id} created. <Link className="underline" href={`/orders/${encodeURIComponent(created.id)}`}>View order</Link></span> : cart.length ? `Total payable: ${money(total.total)}` : 'No items yet'}
        footer={<button form="pos-order-form" type="submit" disabled={placing || (!unconfirmed && (!payable || !verified))} className={posStyles.submit}>{placing ? 'Creating order…' : unconfirmed ? 'Retry order submission' : 'Create order'}</button>}>{orderForm}</Modal>}
      {product && (
        <Customize
          key={editing?.id ?? product.id}
          product={catalog.find(p => p.id === product.id) ?? product}
          editing={editing}
          unavailable={!catalog.some(p => p.id === product.id) || workspace.unavailable.includes(product.id)}
          onClose={() => { setProduct(undefined); setEditing(undefined); }}
          onAdd={add}
        />
      )}
    </>
  );
}

function Stepper({ label, quantity, min, max, onChange }: { label: string; quantity: number; min: number; max: number; onChange: (n: number) => void }) {
  return <div className={posStyles.stepper} role="group" aria-label={`${label} quantity`}>
    <button type="button" aria-label={`Decrease ${label}`} disabled={quantity <= min} onClick={() => onChange(quantity - 1)}><Minus size={15} aria-hidden="true" /></button>
    <output aria-label={`${label} quantity`}>{quantity}</output>
    <button type="button" aria-label={`Increase ${label}`} disabled={quantity >= max} onClick={() => onChange(quantity + 1)}><Plus size={15} aria-hidden="true" /></button>
  </div>;
}

type PosSelection = { baseId?: string; brothId?: string; fillings?: { id: string; quantity: number }[]; unassignedFillings?: number; temperature?: 'Cold' | 'Warm'; sweetness?: number; ice?: string; toppings?: string[]; note?: string };

function Customize({
  product,
  editing,
  unavailable,
  onClose,
  onAdd,
}: {
  product: CatalogProduct;
  editing?: Line;
  unavailable: boolean;
  onClose: () => void;
  onAdd: (line: Line) => void;
}) {
  const initial = editing?.selection as PosSelection | undefined;
  const formId = useId();
  const customizable = !!product.customization.temperature;
  const [base, setBase] = useState(
    initial?.baseId ?? product.customization.defaultBase ??
      product.customization.bases[0]?.id ??
      "",
  );
  const [broth, setBroth] = useState(initial?.brothId ?? product.customization.defaultBrothId ?? '');
  const [fillings, setFillings] = useState<Record<string, number>>(() => Object.fromEntries(initial?.fillings?.map(choice => [choice.id, choice.quantity]) ?? []));
  const [temperature, setTemperature] = useState(
    initial?.temperature ?? product.customization.temperature ?? "Cold",
  );
  const [sweetness, setSweetness] = useState(
    String(initial?.sweetness ?? product.defaultSugar ?? ""),
  );
  const [ice, setIce] = useState((initial?.ice as CatalogProduct['iceLevels'][number] | undefined) ?? product.iceLevels.find(level => level === product.defaultIce) ?? "");
  const [selected, setSelected] = useState<string[]>(initial?.toppings ?? []);
  const [note, setNote] = useState(initial?.note ?? '');
  const choices = product.customization.toppings;
  const broths = product.customization.broths ?? [];
  const group = product.customization.includedFillings;
  const unassignedFillings = group?.mode === 'fixed' ? group.requiredTotal : undefined;
  const selectedFillings = unassignedFillings ? [] : (group?.choices ?? []).flatMap(({ id }) => fillings[id] > 0 ? [{ id, quantity: fillings[id] }] : []);
  const filled = selectedFillings.reduce((sum, item) => sum + item.quantity, 0);
  const selectedChoices = choices.filter(t => selected.includes(t.id));
  const allowedTemperatures = product.temperatures ?? ['Cold', 'Warm'];
  const baseChoice = product.customization.bases.find((b) => b.id === base);
  const brothChoice = broths.find((b) => b.id === broth);
  const validation = unavailable ? 'This product is no longer available.'
    : product.customization.bases.length && !baseChoice ? 'Choose a base.'
    : broths.length && !brothChoice ? 'Choose a broth.'
    : group && !unassignedFillings && filled !== group.requiredTotal ? `Choose exactly ${group.requiredTotal} fillings.`
    : selectedChoices.length > product.maxToppings ? 'Remove add-ons to meet the selection limit.'
    : customizable && !allowedTemperatures.includes(temperature) ? 'Choose a temperature.'
    : customizable && product.sugarLevels.length && !product.sugarLevels.includes(Number(sweetness)) ? 'Choose a sugar level.'
    : customizable && temperature === 'Cold' && product.iceLevels.length && !product.iceLevels.some(level => level === ice) ? 'Choose an ice level.' : '';
  const price =
    product.price + (baseChoice?.price ?? 0) +
    selectedChoices
      .reduce((s, t) => s + t.price, 0);
  return (
    <Modal title={editing ? `Edit ${product.name}` : `Customize ${product.name}`} onClose={onClose} wide="fit"
      toolbar={<div className={posStyles.customHead}>
        <ProductImage product={product} />
        <div>
          <p className="text-xs text-muted">{product.category}</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">Base price {money(product.price)}</p>
        </div>
      </div>}
      footerStatus={<><span className="block text-xs">{validation || (editing ? `${editing.quantity} configured ${editing.quantity === 1 ? 'item' : 'items'}` : 'Configured price')}</span><strong className="text-xl text-primary tabular-nums">{money(price * (editing?.quantity ?? 1))}</strong></>}
      footer={<button type="submit" form={formId} disabled={!!validation} className={posStyles.submit}>{editing ? 'Save item' : 'Add to bag'}</button>}>
      <form id={formId}
        className={posStyles.customForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (validation) return;
          const summary =
            [
              baseChoice?.name,
              brothChoice?.name,
              unassignedFillings ? randomFillingNotice : group && `Included: ${selectedFillings.map(({ id, quantity }) => `${quantity} × ${group.choices.find((choice) => choice.id === id)?.name}`).join(', ')}`,
              customizable ? temperature : "",
              customizable && product.sugarLevels.length ? `${sweetness}% sweetness` : "",
              customizable && temperature === "Cold" && product.iceLevels.length ? ice : "",
              selectedChoices.length ? `Add-ons: ${selectedChoices.map(t => t.portion ? `${t.name} (${t.portion})` : t.name).join(', ')}` : '',
              note.trim(),
            ]
              .filter(Boolean)
              .join(" · ") || product.description;
          onAdd({
            id: editing?.id ?? crypto.randomUUID(),
            productId: product.id,
            name: product.name,
            summary,
            price,
            quantity: editing?.quantity ?? 1,
            selection: {kind:'product',baseId:baseChoice?.id,brothId:brothChoice?.id,fillings:selectedFillings.length ? selectedFillings : undefined,unassignedFillings,temperature:customizable?temperature:undefined,sweetness:customizable&&product.sugarLevels.length?Number(sweetness):undefined,ice:customizable&&temperature==='Cold'&&product.iceLevels.length?ice:undefined,toppings:selectedChoices.map(t => t.id),note:note.trim()},
          });
        }}
      >
        <div className="min-w-0 space-y-4">
        {!!product.customization.bases.length && (
          <label className="block text-sm font-semibold">
            Base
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
        {!!broths.length && <fieldset className="min-w-0"><legend>Broth</legend><p className={posStyles.help}>Choose one, included in the price.</p><div className={posStyles.broths}>{broths.map(b => <label key={b.id} className={posStyles.choice}><input type="radio" name={`${formId}-broth`} value={b.id} checked={broth === b.id} onChange={() => setBroth(b.id)} />{b.image && <Image src={b.image} alt="" width={32} height={32} unoptimized /> }<span className="wrap-anywhere">{b.name}</span></label>)}</div></fieldset>}
        {unassignedFillings && <p className="text-sm">{randomFillingNotice}</p>}
        {editing && needsFillingReview(product, initial) && <p role="status" className="text-sm text-error">{unassignedFillings ? 'Save this item to accept randomly picked fillings.' : 'Choose the fillings before saving.'}</p>}
        {group && !unassignedFillings && <fieldset className="min-w-0"><legend>{group.label}</legend><p role="status" className={posStyles.help}>{filled} of {group.requiredTotal} included fillings selected</p>
          {group.choices.map(({ id, name, image }) => <div key={id} className={posStyles.filling}><span className="flex min-w-0 items-center gap-2 wrap-anywhere">{image && <Image src={image} alt="" width={32} height={32} unoptimized />}{name}</span><Stepper label={name} quantity={fillings[id] ?? 0} min={0} max={(fillings[id] ?? 0) + Math.max(0, group.requiredTotal - filled)} onChange={quantity => setFillings(current => ({ ...current, [id]: quantity }))} /></div>)}
        </fieldset>}
        {customizable && (
          <OptionChips
            label="Temperature"
            options={allowedTemperatures}
            selected={[temperature]}
            onSelect={setTemperature}
          />
        )}
        {customizable && product.sugarLevels.length > 0 && (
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
        </div>
        <div className="min-w-0 space-y-4">
        {!!choices.length && (product.maxToppings > 0 || selectedChoices.length > 0) && (
          <fieldset className="min-w-0">
            <legend>Paid add-ons</legend><p role="status" className={posStyles.help}>{selectedChoices.length} of {product.maxToppings} selected · One portion per choice</p>
            {choices.map((t) => (
              <label
                key={t.id}
                className={posStyles.choice}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={selected.includes(t.id)}
                    disabled={
                      selectedChoices.length >= product.maxToppings &&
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
                  {t.image && <Image src={t.image} alt="" width={36} height={36} unoptimized className="size-9 rounded-lg object-cover" />}
                  <span className="wrap-anywhere">{t.name}{t.portion && <small className="block text-muted">{t.portion}</small>}</span>
                </span>
                <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums">+{money(t.price)}</span>
              </label>
            ))}
          </fieldset>
        )}
        <details>
          <summary className={posStyles.note}>Item note (optional){note && ' · added'}</summary>
          <label className="block"><span className="sr-only">Item note</span>
          <textarea
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
          />
        </label>
        </details>
        </div>
      </form>
    </Modal>
  );
}
