# Phase 1 — Reference Analysis

Source: Google Drive folder **“medical folder”**
<https://drive.google.com/drive/folders/1bBo46SjjQeSRPDif3g81jgC_Lk9OYbIe>

The three screenshots were downloaded from the shared folder and are stored verbatim in
`docs/design-references/` (`1.png`, `2.png`, `3.png`). All measurements below were taken
directly from those files with pixel sampling, then scaled to a 1440 px desktop viewport
(the screenshots are 850–874 px wide captures of a ~1440 px design).

---

## 1. Pages identified

| File | Screen | Content |
|------|--------|---------|
| `1.png` | Site header + Home hero | Logo, 3 nav links, red CTA, mint hero band with eyebrow / H1 / sub-copy / two buttons, white “find an essential” card, start of the About band |
| `2.png` | About band + Contact band + Footer | “A little about us” band, “We’re here to help / Visit us or get in touch” band with 3 detail columns, dark footer |
| `3.png` | Product listing section | “Everyday essentials” eyebrow, red H2 “Basic products, easy to find”, 10-product two-column list, disclaimer |

`1.png` and `2.png` are continuous: the About band begins at the bottom of `1.png`
(`y = 383`) and is repeated at the top of `2.png`. Assembled, the homepage is:

```
Header (sticky-looking, white)
Hero band (mint #EDF5EF)                 ← 1.png
About band (off-white #F6F8F5)           ← 1.png bottom + 2.png top
Contact band (white)                     ← 2.png
Footer (warm grey #645B5B)               ← 2.png
```

`3.png` is a **products section** (its own page section, white background, no header/footer),
reused as the “Products” catalogue screen.

## 2. Colour palette (measured)

| Token | Value | Used for |
|-------|-------|----------|
| `ink` | `#143E39` | All headings (H1/H2/H3), logo wordmark |
| `ink-soft` | `#315652` | Secondary strong text, address values |
| `muted` | `#6B7F79` | Body copy on hero, card paragraphs, helper text |
| `muted-neutral` | `#595758` | Header nav links |
| `brand-red` | `#FF383C` | Eyebrow labels, prices, “PKR” amounts, phone link |
| `brand-red-strong` | `#FF0000` | Filled primary button (“Contact the store”) |
| `mint` | `#EDF5EF` | Hero band background |
| `off-white` | `#F6F8F5` | About band background |
| `white` | `#FFFFFF` | Header, contact band, cards |
| `line` | `#E2E7E6` | 1 px card / divider borders |
| `footer` | `#645B5B` | Footer background |
| `footer-muted` | `#C5C1C1` | Footer supporting text |
| `green-label` | `#357D68` | Small-caps column labels in the contact band |

Notes: no gradients anywhere, no coloured shadows, no third accent colour.
Red is used **only** for eyebrow labels, prices and primary actions.

## 3. Typography

- Family: **Poppins** (geometric sans — single-storey `a`, circular `o/c/e`, straight `y`
  descender, tall x-height). Weights used: 300/400/500/600/700.
- Sentence case everywhere; never Title Case, never all-caps except eyebrows and
  small-caps column labels.
- Eyebrow: 12 px, 700, `letter-spacing .12em`, uppercase, red `#FF383C`.
- H1 hero: ~64 px / 1.06, weight 500–600, `ink`, two deliberate line breaks.
- H2 section: ~42–44 px / 1.15, weight 500, `ink`.
- H2 contact: ~40 px.
- H3 card: ~34 px / 1.2, weight 500.
- Product title: ~21 px, weight 600.
- Body: 17 px / 1.7 weight 400 for hero paragraph, 15 px / 1.65 for cards.
- Price: 16–17 px, weight 700, red.
- Footer wordmark 20 px weight 500, footer copy 12.5–13 px.

## 4. Layout metrics (at 1440 px)

- Container: content spans 63 → 787 of an 850 px capture ⇒ **85.2 %** of viewport,
  i.e. `max-width: 1232px`, horizontally centred, 24 px gutters.
- Header: ~112 px tall, white, symmetric padding; logo left, nav centred-right,
  red pill CTA flush right.
- Hero band: ~518 px tall, mint, two columns (`1.2fr / 0.8fr`, ~60/40) with a 32 px gap;
  right column holds the white card.
- Card: white, radius **16 px**, 1 px `#E2E7E6` border, soft blur shadow, 28 px padding.
- Buttons: radius 8 px, height 44 px (“Explore products” filled red, “Visit our store”
  outlined red 2 px with red text), 18 px horizontal padding, 13.5 px semibold label.
- Header CTA: radius 8 px, 40 px tall, 22 px horizontal padding, solid `#FF0000`.
- About band: mint → off-white, 2-column: heading left (~40 %), paragraph right (~60 %),
  60 px vertical padding.
- Contact band: white, 3 equal columns of label + value stack, 56 px vertical padding.
- Footer: ~135 px tall, single row: wordmark + tagline left, 2-line legal note right,
  muted grey text.
- Products section: eyebrow, red H2, supporting line, then a **2-column** list of
  full-width cards (row: name/subtitle left, price right), 12 px row gap, 16 px card radius.

## 5. Component inventory

1. `SiteHeader` — logo, nav (`Products`, `About us`, `Contact`), red CTA `Contact the store`.
2. `Eyebrow` — uppercase red micro-label.
3. `PrimaryButton` (filled red) / `OutlineButton` (2 px red outline).
4. `InfoCard` (white, radius 16, bordered) — eyebrow, H3, paragraph, red phone, hours.
5. `SectionHeading` (eyebrow + H2 + optional supporting copy).
6. `AboutBand` (two-column heading/paragraph).
7. `ContactColumns` (3 label/value stacks).
8. `SiteFooter` (wordmark, tagline, legal note).
9. `ProductRowCard` (name + subtitle left, price right) — the reference’s product card.
10. `DisclaimerLine` — 13 px muted line under lists.

## 6. Responsive observations

Only desktop captures exist. The design is a simple 2-column → 1-column system, so the
responsive translation keeps the identical visual language:

- ≥ 1024 px: as captured (two columns, 3 contact columns).
- 768–1023 px: hero stacks (copy then card), contact becomes 2 + 1.
- < 768 px: everything single column, H1 → 40–44 px, H2 → 32 px, header collapses to
  logo + hamburger / icon actions, buttons full-width where they are the primary action.
- Product list: 2 columns → 1 column below 768 px, price stays right-aligned.

## 7. Design decisions for un-captured screens

The reference covers the homepage and the product-listing section only. The remaining
screens required by the brief reuse the **same** tokens and components:

- Cards are always white with a 1 px `#E2E7E6` border and 16 px radius.
- Red is reserved for eyebrows, prices, and the single primary action per screen.
- No new section types are invented for the homepage: it stays exactly
  `hero → about → contact → footer`, with the reference product list placed directly
  after the hero (as in `3.png`) so featured / best-selling / offer products live on the
  homepage **inside** the reference layout rather than in invented sections.
- Admin dashboard inherits the same palette and type scale, in a denser two-column shell.
