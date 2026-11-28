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
- `/analytics`: paid demand and preparation counts by product and topping, with WIB order-date and source filters, CSV, and a printable preparation list. All dates is the default so older preorders are visible. Ready for pickup is already prepared. Unpaid orders and proofs awaiting verification are listed separately.
- `/analytics?view=finance`: overview, unified product/add-on profitability, Master HPP, operating expenses, and financial trends. Requires the matching API release and migrations through `011_product_hpp.sql`.
- `/orders`: status counts, search and filters, 10 orders per page, export all orders to CSV, and open individual details. Use the table to advance paid orders through Received, Preparing, Ready for pickup, and Picked up. Selection stays on the current page and is limited to one fulfillment stage. Pickup requires confirmation.
- `/orders/[id]`: review QRIS proof, advance fulfillment, cancel with a reason, or restore a cancelled order. Set `CUSTOMER_SITE_URL` if re-upload links should point to a customer site other than `https://delisoy.shop`.
- **Edit order** under **Items and total** removes mistaken, originally priced add-ons from one eligible QRIS order line at any fulfillment stage. For picked-up orders, remove only add-ons not handed over. Pickup time, rewards already granted, and original costs for retained items stay on record. Cancelled orders stay cancelled. If payment or proof is on record, match the merchant amount to the corrected total. The edit never charges or refunds money. Review the change under **Order edit history**. Requires the API and `013_order_corrections.sql`.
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

Sales and Preparation Analytics reuse the workspace order pages, without order-detail calls or polling the whole dataset. Refresh before printing a new prep list. These operational views do not use finance event IDs or finance price snapshots. Toppings are reported in ordered portions; historical option labels use catalog names when available and stored IDs otherwise. Product line revenue includes add-ons and excludes order-level adjustments. There are no verified recipes or partial prep quantities.

Cancellation does not issue a refund. Order drafts currently live only on the POS screen; leaving that screen discards an unsubmitted bag. Submitted orders retain their price and customization summaries.

## Financial reporting

- **All orders**, the default finance view, projects revenue and profit for non-cancelled orders by order date (WIB). It separates paid from unpaid or unverified order value and applies merchandise reductions recorded through the report end date. All Finance views, including **Picked up**, use the latest saved Master HPP for past and future orders. Saving HPP refreshes the overview, profitability and trends together without changing order records. Historical add-on prices are never guessed; combined line revenue remains in the reporting details.
- **Picked up** reports verified paid sales by pickup date (WIB). Recorded merchandise refunds and reductions apply on their posting date, no earlier than pickup. Expenses use the date incurred in both views. Record a refund only after confirming it outside Delisoy.
- **Awaiting verification** covers unpaid orders, and **Verified, awaiting pickup** covers paid Received, Preparing, and Ready for pickup orders. Both use order dates and show projected profit. Operating expenses are scoped to the selected dates and event, not to order status, so do not add the net profit shown by separate filters.
- Gross sales are recorded merchandise prices before discounts. Net revenue subtracts discounts and recorded merchandise reductions. Tax, packaging charges, and delivery charges are shown separately. Gross profit subtracts HPP; net profit subtracts recorded operating expenses. Net margin is not applicable when net revenue is zero or negative.
- **Export Order Details CSV** uses the current order scope, date range and event. It exports one row per menu and add-on combination within each order, without subtotal rows. Amounts are in IDR; unknown prices or costs are blank. A merchandise refund for a sale outside the pickup report's period appears as an adjustment-only row with zero quantity and HPP.
- Manage costs under **Finance → Master HPP**, grouped into Main products and Add-ons. Enter a cost per selling unit; the change applies immediately. Selling prices come from the catalog and cannot be changed here. Edits append a version with a concurrency check. Broth and included fillings are covered by bowl costs, not separate cost entries. Advanced event/refund/reconciliation controls remain collapsed in Finance.
- Historical pickups without a verified date are excluded until reconciled. Missing price splits are shown as unallocated, and unsupported costs or profits as incomplete rather than zero. Unverified event assignments stay unassigned. Net profit and margin reflect recorded expenses only until a closed period’s expense coverage is confirmed. Expense edits invalidate confirmations.

## Checks

```sh
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

With the dev server running, execute `scripts/check-orders.mjs` via Playwright MCP's `browser_run_code_unsafe` (`filename`). It covers the Orders page at 390, 768, 1440, and 1920px and uses an in-browser API fixture for workflow tests.

Run `scripts/check-analytics.mjs` the same way for the prep report, filters, CSV, print media, and layout from 320 to 1440px. It intercepts API requests and does not write to the database.

Run `scripts/check-finance.mjs` for the finance tab, date and event filters, HPP approval, expenses, exports, and responsive layout. API fixtures are isolated in the browser. The API repository also provides `pnpm run test:finance` for a disposable PostgreSQL database.

With `pnpm exec next dev --port 3109`, run `scripts/check-order-correction.mjs` through Playwright MCP. It intercepts all API requests. The API's `pnpm run test:order-correction` exercises the same correction against a migrated disposable PostgreSQL database supplied via `TEST_DATABASE_URL`.

Apply `011_product_hpp.sql` before starting the new API. It is retained because it has already been applied locally and preserves version compatibility; no existing cost amounts are changed. The product editor does not manage HPP.
