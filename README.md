# Delisoy Admin

Use Node.js 24 and pnpm 12.21.0. For the initial npm migration, run `pnpm import` before removing `package-lock.json`, remove the old `node_modules`, then run `pnpm install --frozen-lockfile`. Keep the npm lockfile until installation and validation succeed; then remove it and commit `pnpm-lock.yaml`. Use `pnpm install --frozen-lockfile` in CI once that lockfile is committed.

English-language staff workspace for the Delisoy campus bazaar. Separate Next.js application, using the customer app's cream–olive palette, local Plus Jakarta Sans and Playfair Display fonts, and product photography.

## Run

```sh
pnpm install
pnpm run dev
```

Open http://localhost:3002.

## Screens

- `/`: order counts, recorded demo payments, latest orders, popular items, activity.
- `/orders`: search, filter, export CSV, and open a detail page by clicking any part of an order row.
- `/orders/[id]`: review QRIS proof, advance fulfillment, cancel with a reason, or restore a cancelled order. Set `CUSTOMER_SITE_URL` if re-upload links should point to a customer site other than `https://delisoy.shop`.
- `/pos`: product customization, Build Your Bowl, quantity controls, customer details, order creation.
- The old `/preparation` URL redirects to `/orders`. The active queue starts with orders awaiting QRIS verification; verify and advance from the detail view.
- `/products`: add/edit product details, prices, images, allowed sugar/ice levels and defaults, default temperature/base, topping choices and limits, visibility, and availability. POS reads saved configuration.

Images accept PNG/JPEG/WebP up to 600 KB and 4096 × 4096. They remain in browser storage; storage failures keep the editor open and preserve existing saved records. Sugar defaults must match allowed levels. Ice is omitted for Warm orders. Existing orders keep their snapshots. Shared topping creation, pricing, and image management still require a separate option editor; this version selects from existing topping choices.

Product options use touch-friendly chips and constrained default dropdowns. Removing a default automatically selects the first remaining option and announces the change. Existing custom sugar percentages remain selectable; new configuration uses standard 0/25/50/75/100 chips. Allowed temperatures are configurable; removing Cold clears ice options. Topping selection supports search and a bounded maximum-count stepper. Save is enabled only for changed, valid products.
- `/event`: event name, booth location, pickup date and hours, and the preorder cutoff in WIB.
- `/sales`: sales period, QRIS, tax and packaging fees. Select **Bazaar open** to create walk-in orders.

## Important limits

This is an interactive local demo, **not a production admin system**. All records are sample data saved in this browser's localStorage. There is no API connection, login, payment verification, multi-device synchronization, or server persistence. Event and availability settings do not change the customer application. The customer app and API were not modified.

POS mirrors the customer demo's Rp2,000 packaging and 10% tax; business fees still require confirmation. Payment is a separate manual record, never proof of receipt. Cancellation does not issue a refund. Order drafts currently live only on the POS screen; leaving that screen discards an unsubmitted bag. Submitted orders retain their price and customization summaries.

Before live use: align API contracts (pickup-only, sources, event, cancellation), introduce server-side staff authorization and persistent storage, server quotes and validation, idempotent order creation, atomic status updates, and a server audit trail. Do not expose existing unprotected API order endpoints publicly.

## Checks

```sh
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

Browser regression checked all six routes at 390, 768, 1024, and 1440px with headless Microsoft Edge, including the POS → manual payment → preparation → pickup flow and refresh persistence. Actual iPad/Android on-screen keyboards and physical devices still need testing.
