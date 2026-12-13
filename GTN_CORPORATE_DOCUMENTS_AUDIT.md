# GTN Corporate Documents Audit

## Scope
Audited public site (`/public`), admin app (`/admin`), API (`/server`), DB migrations (`/server/migrations`), and generated-document code paths.

## Current implementation (observed)

### Branding / logo
- Public site used a temporary inline SVG wordmark (`public/src/components/common/BrandLogo.tsx`) and GTN favicon/manifest references in `public/index.html` + `public/public/*`.
- Admin console used text-only `GTN` marks in sidebar/login (`admin/src/components/Layout.tsx`, `admin/src/pages/Login.tsx`, `admin/src/styles.css`).
- Legacy marketing source (`3d-motion-logistics-website-main`) still contains old Velcotiy branding; not used by live GTN public/admin apps.
- No shared reusable corporate document letterhead asset existed for PDFs/emails.

### Reference numbers / IDs
- `server/src/lib/ids.ts` generated:
  - shipment refs: `GTN-<random>` (non-sequential, acceptable format)
  - quotes/enquiries: `QTE-` / `ENQ-`
  - invoices: sequential `INV-YYYY-000001` (derived from DB insert id)
  - receipts: sequential `RCT-YYYY-000001` (derived from DB insert id)
  - payment references: no customer-facing GTN payment reference column; only optional payer-provided `reference_number`.
- Customer-facing exposure of internal IDs found in admin UI/links/routes (`/invoices/:id`, `/receipts/:id`, `/shipments/:id`) and in some admin labels (`#id` fallbacks). Public tracking correctly uses tracking reference; no public internal ID leak found in public API.

### Public tracking
- Route: `GET /api/public/tracking/:reference` (`server/src/routes/public.ts`).
- Public payload is explicitly allowlisted by `server/src/services/public-tracking.ts` (masks email/phone, excludes internal notes/financial/staff/auth/private docs/IDs). Good baseline.
- Public tracking page: `public/src/pages/TrackingPage.tsx` at `/track?tracking=...` (also supports query param). No printable/shareable tracking document and no QR code.

### Documents / PDF generation
- PDF generation used `pdfkit` in `server/src/services/pdf.ts`.
- Invoice PDF: basic header + table + totals + "Balance due" only; no branded logo, no stamp/watermark, no payment progress/ledger, no clear partial-payment treatment.
- Receipt PDF: basic "Payment received" summary; no logo, no payment reference, no previous/paid-to-date breakdown for partials, no paid-in-full/partial stamp treatment.
- No tracking document PDF existed. No shared document design system.

### Payments / accounting
- Payment recording (`server/src/routes/payments.ts`) is transactional, locks invoice row (`FOR UPDATE`), validates currency/status/overpayment, inserts confirmed payment + receipt atomically, recomputes invoice status.
- Idempotency key supported (header/body/hash fallback) prevents duplicate submissions.
- Reversal flow exists (`POST /api/payments/:id/reverse`) and recomputes invoice status; reversed payments excluded from totals.
- Invoice status recompute in `server/src/services/shipments.ts`.
- Gaps: no customer-facing payment reference; receipt number derived from receipt DB id; invoice number derived from invoice DB id; receipts/invoices PDFs lacked partial-payment clarity and professional identity.

### Admin document experience
- Invoices: view/download PDF/email/issue/void/edit draft/record payment exist (`admin/src/pages/InvoiceDetail.tsx`). Missing branded preview cues and explicit "print/reprint" affordance labels; receipt generation happens on payment (correct) but no explicit "generate receipt" action needed beyond recorded payment.
- Receipts: list/detail/PDF/email exist. Missing payment reference visibility and partial-payment context.
- Shipments: detail has tracking timeline/events/financials; no tracking document download/print action.
- Search: admin list search uses `q` but references were sequential/internal-id-based formats.

### Email/templates
- Invoice/receipt/instructions emails exist (`server/src/routes/emails.ts`, `server/src/routes/receipts.ts`) with plain branded HTML/text but no logo asset/header system and include raw references.

## Key risks / issues to fix
1. Sequential customer-facing invoice/receipt numbers expose business volume and derive from DB IDs.
2. Payments lack customer-facing GTN payment references.
3. Internal numeric IDs are used in admin URLs and some UI fallbacks (admin-only, but avoid exposing IDs as document references; keep IDs internal).
4. No tracking document PDF/print/share flow and no QR code.
5. Invoice/receipt PDFs are generic and do not clearly represent partial payments / stamps / corporate identity.
6. Branding inconsistent (admin text mark, public inline mark, no document logo).
7. Need safe migration/backfill for existing invoice/receipt/payment references while preserving record access/relations.

## Planned safe changes
- Add crypto-safe unique reference generator + DB uniqueness/columns for payment reference, receipt public refs, invoice refs (keep existing columns, backfill/migrate format safely).
- Add tracking document PDF endpoint + admin/public download/print actions + QR (real tracking URL).
- Rebuild PDF design system (shared letterhead, stamps, payment ledger/progress, GTN palette) for invoices/receipts/tracking docs.
- Add GTN SVG logo assets and wire into public/admin/favicon/email/pdf.
- Improve admin payment/receipt/invoice/shipment screens to show references, balances, history, print/download/reprint actions.
- Add tests/verifications for refs uniqueness/collision behavior, QR decode, payment math scenarios, and public tracking data safety.
