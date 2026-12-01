# Shaheen Medical Centre — Medical Store E-Commerce

A complete, database-driven online medical store for **Shaheen Medical Centre** (Shinkiari, Mansehra, KPK).
The storefront reproduces the supplied design references; the backend is a secure REST + server-rendered
Express application backed by PostgreSQL.

- **Frontend** — HTML5, Tailwind CSS, TypeScript (no frontend framework), Lucide icons rendered server-side
- **Backend** — Node.js, Express, TypeScript
- **Database** — PostgreSQL (normalised schema, migrations, seed data, indexes, foreign keys, transactions)

---

## 1. Quick start

```bash
git clone <repo-url> && cd ShaheenMedicalStore
npm install

cp .env.example .env          # then edit DATABASE_URL and SESSION_SECRET

npm run build                 # tailwind → public/assets/css, TS → dist/ + public/assets/js
npm run migrate               # create the schema
npm run seed                  # seed catalogue, admin user, demo customers, coupons
npm start                     # http://localhost:3000
```

### Database

Create the database once (any PostgreSQL 14+ server):

```bash
createdb shaheen_medical
# or: psql -c "CREATE DATABASE shaheen_medical;"
```

`DATABASE_URL=postgresql://user:password@host:5432/shaheen_medical`

Re-seed from scratch at any time:

```bash
npm run db:reset      # drops + re-applies migrations, then seeds
```

### Seeded accounts

| Role | Email | Password |
|------|-------|----------|
| Administrator | `admin@shaheenmedical.pk` | `Admin@12345` |
| Customer | `customer@example.com` | `Customer@12345` |
| Customer | `bilal@example.com` | `Customer@12345` |

> Change `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env` before seeding a real deployment.

### Demo coupon codes

| Code | Effect |
|------|--------|
| `SHAHEEN10` | 10 % off (min order PKR 500, max PKR 500) |
| `WELCOME200` | PKR 200 off orders over PKR 1,500 |

---

## 2. Project structure

```
src/
├── client/                     # browser TypeScript (progressive enhancement only)
│   └── app.ts                  # cart, wishlist, live search, checkout UX
├── server/
│   ├── config.ts               # env parsing + validation
│   ├── app.ts                  # express app, security middleware, rate limits
│   ├── index.ts                # bootstrap + graceful shutdown
│   ├── db/
│   │   ├── pool.ts             # pg pool, query helpers, transactions
│   │   ├── migrate.ts          # migration runner (checksum-verified)
│   │   ├── seed.ts             # idempotent development seed
│   │   └── migrations/001_init.sql
│   ├── lib/
│   │   ├── icons.ts            # Lucide → inline SVG
│   │   └── views.ts            # EJS engine + layout wiring
│   ├── middleware/             # auth, csrf, upload, locals, error handler
│   ├── routes/                 # web (pages), api (JSON), admin
│   ├── services/               # catalog, cart, orders, admin, auth, wishlist
│   ├── validation/schemas.ts   # zod schemas (server-side validation)
│   └── views/
│       ├── layouts/            # main (store) + admin shells
│       ├── partials/           # header, footer, product row, timeline, flash
│       ├── pages/              # customer-facing screens
│       ├── admin/              # dashboard, orders, products, reports…
│       └── errors/             # 403 / 404 / generic
├── shared/                     # types + money/date formatting used by both sides
└── styles/tailwind.css         # design tokens + component layer
docs/
├── DESIGN-ANALYSIS.md          # Phase 1 reference analysis (measured)
├── screenshots/                # rendered pages (visual QA)
└── design-references/          # the original reference screenshots
scripts/
├── generate-product-images.mjs # reproducible packshot assets
├── copy-assets.mjs             # self-hosted Poppins files
└── smoke-test.mjs              # 67-check end-to-end HTTP suite
```

---

## 3. Design fidelity

The three reference screenshots were downloaded from the supplied Google Drive folder and analysed
pixel-by-pixel before any code was written — see **[docs/DESIGN-ANALYSIS.md](docs/DESIGN-ANALYSIS.md)**.

Measured tokens now implemented in Tailwind:

| Token | Reference value | Usage |
|-------|-----------------|-------|
| Ink | `#143E39` | headings, logo |
| Ink soft | `#315652` | secondary text |
| Muted | `#6B7F79` | body copy |
| Brand red | `#FF383C` | eyebrows, prices, phone link |
| Brand strong | `#FF0000` | primary button surface |
| Mint | `#EDF5EF` | hero band |
| Off-white | `#F6F8F5` | about band |
| Line | `#E2E7E6` | 1 px borders |
| Footer | `#645B5B` | footer surface |
| Typeface | **Poppins** 300–700 (self-hosted) | all text |

Layout: 1232 px shell (85.2 % of a 1440 px viewport, matching the reference), 68/74 px header,
518 px hero band split 59/41, 16 px card radius, 8 px button radius.
The homepage follows the captured order exactly — **header → hero → about → product list → contact → footer** —
with additional products, offers and trust signals placed *inside* those bands rather than in invented sections.

---

## 4. Features

### Customer-facing
- Reference-accurate homepage, product catalogue, product detail, about, contact, cart, checkout,
  order confirmation, guest order tracking, account area, wishlist, notifications.
- Live search (debounced, server-backed), category/brand/price/availability/prescription filters,
  sorting by price, popularity or recency, pagination.
- Database-backed cart for guests **and** signed-in customers (guest cart merges on sign-in).
- Coupons (percentage/fixed, minimum spend, caps, expiry, usage limits).
- Prescription upload at checkout (JPG/PNG/WEBP/PDF, 5 MB, up to 4 files) stored **outside** `public/`.
- Order tracking with the full status ladder: pending → prescription review → confirmed → processing →
  ready for dispatch → shipped → delivered (plus cancelled).
- In-app order notifications; email/SMS/WhatsApp channels are modelled in the schema for future integration.
- Responsive from 360 px phones to wide desktops; skip link, visible focus rings, reduced-motion support.
- SEO: per-page titles/descriptions, canonical URLs, semantic landmarks, Open Graph,
  `Pharmacy`, `Product` and `ItemList` JSON-LD, clean URLs.

### Administration (`/admin`)
- Dashboard KPIs (sales, orders, customers, products, low stock, pending orders/prescriptions), 14-day chart,
  best sellers, attention queue.
- Orders: filter by status, search, detail view, status transitions (with automatic stock restoration on cancel),
  internal notes, history, prescription review inline.
- Products: create/edit, image upload, pricing + discounts, stock, category/brand, prescription flag,
  featured/active flags, SEO fields, alternatives, quick stock adjustment.
- Categories & brands, inventory (low-stock alerts, journal of every movement), customers
  (lifetime value, order history, disable account), coupons, reports (daily/weekly/monthly sales,
  orders by status/payment/city, inventory valuation, best sellers), store settings.

### Security
- bcrypt (cost 12) password hashing; session regeneration on login/logout.
- Session store in PostgreSQL (`connect-pg-simple`), `httpOnly`, `sameSite=lax`, secure cookie in production.
- Role-based access control (`customer`, `staff`, `admin`) and a hard `requireAdmin` gate on `/admin`.
- Synchroniser-token CSRF on every state-changing request (including multipart, verified after parsing).
- Zod validation on all inputs; parameterised SQL everywhere (no string interpolation of values).
- Server-side re-pricing and stock verification inside a transaction — browser prices are never trusted.
- Helmet CSP, `X-Content-Type-Options`, referrer policy, frame ancestors.
- Rate limiting on all routes plus a stricter limit on authentication.
- Uploads: MIME + extension allow-list, random filenames, size caps, private storage;
  prescriptions are streamed only to authenticated administrators, never served publicly.
- EJS auto-escaping for all interpolated output; JSON-LD is emitted with `<` escaped.

---

## 5. API

Server-rendered pages are the primary interface; these JSON endpoints power the client-side enhancements.
All state-changing calls require the `x-csrf-token` header (or a `_csrf` form field).

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/health` | liveness |
| GET | `/api/search?q=` | live search suggestions (max 6) |
| GET | `/api/products` | filtered product list |
| GET | `/api/products/:slug` | single product |
| GET | `/api/cart` | current cart + totals |
| POST | `/api/cart/add` | add item (clamped to stock) |
| POST | `/api/cart/update` | change quantity |
| POST | `/api/cart/remove` | remove line |
| POST | `/api/cart/coupon` | apply coupon |
| POST | `/api/wishlist/toggle` | save/unsave (auth) |

---

## 6. Testing

```bash
npm run migrate && npm run seed
npm start                       # in one terminal
npm test                        # 67-check end-to-end suite in another
```

The suite (`scripts/smoke-test.mjs`) exercises navigation, search/filtering, cart maths and stock clamping,
coupons, CSRF enforcement, guest checkout, the prescription gate (order blocked without a file, accepted with one),
order tracking with phone verification, authentication, role separation, customer management,
admin CRUD, stock adjustment, prescription review, and confirms prescription files are **not** publicly reachable.

Latest run: **67 / 67 checks passing**.

### Visual regression

`npm run check:build` runs as the last step of `npm run build` and fails the build if:

- the compiled Tailwind bundle is missing core component classes or is suspiciously small
  (this catches content globs that stop matching on a case-sensitive filesystem), or
- runtime assets are absent — product packshots, the five self-hosted Poppins weights, the client bundle.

`.github/workflows/capture.yml` builds, migrates, seeds, runs the smoke suite against a throwaway
Postgres service, then renders the storefront, the add-to-cart → checkout flow, and the signed-in
admin pages with Playwright, committing them to `docs/screenshots/`. Compare them with
`docs/design-references/` when reviewing a design change.

---

## 7. Known limitations

- Payments are **Cash on Delivery** (plus a manual Easypaisa/JazzCash path). The `payments` table and
  `payment_method` enum are ready for a gateway integration, but no live gateway is wired up.
- Email/SMS/WhatsApp delivery is modelled (`notifications.channel`) but only the in-app channel sends today.
- Product imagery is generated in-repo (clean white packshots, `scripts/generate-product-images.mjs`)
  rather than licensed photography; administrators can upload real photos per product.
- Reviews are seeded and displayed, but customers cannot yet submit their own from the storefront.
- Stock is reserved at checkout only (no warehouse/location split), and cancelled orders restore stock
  automatically but past low-stock alerts are not replayed.
- The reference folder contained only desktop captures for the homepage and product list, so tablet/mobile
  layouts follow the same design language rather than a supplied mobile mock.
- Addresses are captured per order; the `addresses` table exists for saved address books but is not yet
  surfaced in the account UI.
