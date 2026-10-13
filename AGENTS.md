# Delisoy Admin

English-only staff UI. Keep cream–olive Delisoy branding, local fonts, and existing product assets. Tablet/desktop-first workspace with accessible narrow-screen fallback. Do not copy the customer app's 480px shell.

Use Next.js App Router, strict TypeScript, Tailwind utilities, Zod, React Hook Form, and Zustand for local demo state. `src/app/globals.css` contains tokens only. No new UI frameworks. Keep demo labeling visible; never imply real payment verification or API connectivity.

Do not modify sibling customer/API projects without explicit scope. Read installed Next.js documentation in `node_modules/next/dist/docs/` before changes involving framework conventions.

Run lint, typecheck, test, build, and responsive browser checks after changes. Production requires backend authorization and persistence; UI-only protection is insufficient.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
