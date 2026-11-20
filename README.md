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
- `/orders`: status counts, search and filters, 10 orders per page, export all orders to CSV, and open individual details. Use the table to advance paid orders through Received, Preparing, Ready for pickup, and Picked up. Selection stays on the current page and is limited to one fulfillment stage. Pickup requires confirmation.
- `/orders/[id]`: review QRIS proof, advance fulfillment, cancel with a reason, or restore a cancelled order. Set `CUSTOMER_SITE_URL` if re-upload links should point to a customer site other than `https://delisoy.shop`.
- `/pos`: product customization, Build Your Bowl, quantity controls, customer details, order creation.
- The old `/preparation` URL redirects to `/orders`. The active queue starts with orders awaiting QRIS verification. Open **Review payment** and match the proof against the merchant transaction before recording payment. Uploads do not approve themselves, and the table cannot approve payment or cancel orders in bulk.
- `/products`: add/edit product details, prices, images, allowed sugar/ice levels and defaults, default temperature/base, topping choices and limits, visibility, and availability. POS reads saved configuration.

Images accept PNG/JPEG/WebP up to 600 KB and 4096 × 4096. They remain in browser storage; storage failures keep the editor open and preserve existing saved records. Sugar defaults must match allowed levels. Ice is omitted for Warm orders. Existing orders keep their snapshots. Shared topping creation, pricing, and image management still require a separate option editor; this version selects from existing topping choices.

Product options use touch-friendly chips and constrained default dropdowns. Removing a default automatically selects the first remaining option and announces the change. Existing custom sugar percentages remain selectable; new configuration uses standard 0/25/50/75/100 chips. Allowed temperatures are configurable; removing Cold clears ice options. Topping selection supports search and a bounded maximum-count stepper. Save is enabled only for changed, valid products.
- `/event`: event name, booth location, pickup date and hours, and the preorder cutoff in WIB.
- `/sales`: sales period, QRIS, tax and packaging fees. Select **Bazaar open** to create walk-in orders.

## Important limits

The authenticated admin app proxies requests to the configured Delisoy API. For local development, configure `API_URL` and the API's staff account and database. Browser checks intercept requests and use synthetic orders; do not run mutation tests against live orders.

The list API supports status, limit, and offset but does not support all dashboard filters. The dashboard uses the existing workspace fetch and paginates the fully filtered results in the browser. Bulk updates reuse the individual status endpoint and are not atomic across orders. A failed or unconfirmed row is reported separately and the list refreshes from the server.

Cancellation does not issue a refund. Order drafts currently live only on the POS screen; leaving that screen discards an unsubmitted bag. Submitted orders retain their price and customization summaries.

## Checks

```sh
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

With the dev server running, execute `scripts/check-orders.mjs` via Playwright MCP's `browser_run_code_unsafe` (`filename`). It covers the Orders page at 390, 768, 1440, and 1920px and uses an in-browser API fixture for workflow tests.
