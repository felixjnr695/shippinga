# GTN Tracking Experience Completion Report

## Scope
Implemented in this repo only (`/home/milikoder/code2/shippinga`). No sibling repos accessed. `prompt.txt` was not modified.

## 1. Initial tracking implementation discovered

**Public frontend**
- Route: `/track` in `public/src/App.tsx` (`TrackingPage` lazy-loaded).
- Page: `public/src/pages/TrackingPage.tsx` (pre-existing tracking UI; redesigned in this pass).
- API client: `public/src/lib/api.ts` calls:
  - `GET /api/public/tracking/:reference` (`publicApi.tracking`)
  - `GET /api/public/map-config` (`publicApi.mapConfig`)
- Existing links to `/track` existed in nav/footer/hero/CTA areas.

**Backend**
- Public route: `server/src/routes/public.ts`
  - `GET /api/public/tracking/:reference` (rate-limited, trims/uppercases ref, max length 40).
  - Looks up non-archived shipment by `tracking_reference`.
  - Returns only public-safe projection from `buildPublicTracking(...)`.
  - Returns 404 `not_found` for unknown/archived refs.
- Public-safe projection: `server/src/services/public-tracking.ts`
  - Explicit allowlist; masks email/phone; excludes internal/financial/staff/raw contact fields.
  - Includes timeline events only where `is_public=1`, `is_active=1`, `superseded_by_id IS NULL`.
  - Exposes coordinates only for map events with valid lat/lng.
  - Declared value/customs shown only when `show_declared_value` is enabled.

**Data model / status values (actual backend)**
- Shipment statuses (`server/src/lib/constants.ts`): `created`, `ready_for_dispatch`, `picked_up`, `in_transit`, `at_facility`, `customs_processing`, `out_for_delivery`, `delivered`, `exception`, `on_hold`, `cancelled`.
- Tracking endpoint reads shipment fields including sender/recipient details, parcel/package fields, declared value/currency/show flag, customs info, estimated delivery, timestamps; and tracking events (status/title/description/event_at/location/address/lat/lng).

## 2. Homepage tracking section implemented

**File:** `public/src/sections/home/HomeSections.tsx` (`HomeTracking`), rendered by `public/src/pages/HomePage.tsx` immediately after `<Hero/>` and before `<Journey/>`.

Features:
- Premium GTN-styled strip (uses existing palette/tokens/buttons/type/spacing conventions).
- Heading “Track your shipment.” + supporting copy.
- Labeled tracking reference input with search icon.
- Visible “Track shipment” primary action.
- Keyboard submit (native form submit / Enter).
- Trims whitespace; blocks empty submission with inline validation message.
- On submit navigates to `/track?tracking=<encoded reference>` (safe URL encoding).
- Shows a brief “Opening…” disabled state during navigation handoff.
- No fabricated shipment data shown.

## 3. Tracking page redesign

**File:** `public/src/pages/TrackingPage.tsx` (full redesign, same route/API).

### Structure
- **A. Search area:** page hero heading, explanatory copy, labeled input, Track action, loading/validation states, preserved query param.
- **B. Shipment overview:** reference, origin→destination, prominent status pill, overview grid (status/origin/destination/booking date/last update/estimated delivery when available).
- **C. Progress:** visual 5-step progress rail (Booked, Collected, In transit, Out for delivery, Delivered) mapped from actual backend statuses; terminal statuses (`exception`, `on_hold`, `cancelled`) show a clear terminal notice instead of fake progress.
- **D. Route:** origin/destination band, recorded location list (from actual timeline locations), Leaflet map only when backend provides map coordinates (`hasMapData`/`mapEvents`); no invented hubs/coordinates/GPS.
- **E. Package details:** description/type/quantity/weight/dimensions/special handling/declared value/customs only when present.
- **F. Parties:** sender/receiver cards show only available public-safe fields (masked email/phone as provided by API).
- **G. Support:** contact CTA.

### Timeline
- Uses actual `shipment.timeline` events.
- Reverse-chronological display (latest first) with clear current marker.
- Shows title/status, date/time, location, description, address when available.
- Distinguishes current/latest event; no fabricated events.

## 4. Backend/API integration

- Reused existing public endpoint: `GET /api/public/tracking/:reference` (no new tracking system).
- Reused existing `publicApi.tracking` client and response types.
- No mock API/hardcoded results.
- Server-side validation/rate limiting already present; reference trimmed/uppercased and length-limited.
- Parameterized SQL used by existing route.
- Public projection remains allowlisted/masked; no internal DB errors exposed.
- No backend status semantic changes.

**Document/invoice exposure check:** no public document/invoice endpoint exists in public routes; tracking UI does not render/download documents. This avoids exposing other customers' documents.

## 5. Status mapping (UI)

Actual backend status -> UI label:
- `created` -> Shipment created / Booked step
- `ready_for_dispatch` -> Ready for dispatch / Booked step
- `picked_up` -> Picked up / Collected step
- `in_transit` -> In transit / In transit step
- `at_facility` -> At facility / In transit step
- `customs_processing` -> Customs processing / In transit step
- `out_for_delivery` -> Out for delivery / Out for delivery step
- `delivered` -> Delivered / Delivered step
- `exception` -> Exception (terminal notice)
- `on_hold` -> On hold (terminal notice)
- `cancelled` -> Cancelled (terminal notice)

Unknown statuses fall back to a humanized label and neutral styling (no backend change).

## 6. Error/empty/loading states

- Initial: clean prompt, no fabricated details.
- Loading: spinner + “Looking up your shipment”, submit disabled.
- Empty/invalid input: inline message, focus returned to input.
- Not found (404): clear “No shipment found” state, preserves entered reference, allows retry.
- Server/network error: clear unavailable message + Retry action + Contact GTN; not presented as “not found”.
- Incomplete data: renders only available fields; omits missing sections/values; no invented values.

## 7. Security/privacy checks

- Public API projection is allowlisted (`buildPublicTracking`) and masks email/phone.
- No internal IDs/staff metadata/raw contact details exposed by public tracking payload.
- No public invoice/document links exposed.
- Tracking lookup uses parameterized query and rate limiting.
- UI renders only returned public fields.

## 8. Verification run

Executed (real):
- `public`: `npm run typecheck` ✅
- `public`: `npm run build` ✅ (Vite build succeeded)
- `public`: `npm run lint` ✅
- `server`: `npm run typecheck` ✅

Static/functional code checks (real):
- Homepage renders `HomeTracking` immediately after `Hero` (`public/src/pages/HomePage.tsx`).
- Homepage tracking form validates empty input, encodes ref, navigates to `/track?tracking=...`.
- Tracking page reads `tracking` query param, auto-populates input, auto-runs lookup on load/param change.
- Tracking page uses real `publicApi.tracking` endpoint; no mock data.
- Existing `/track` route and nav/footer links remain.

Not run (environment limitation):
- No live MySQL/API runtime was started in this session, so end-to-end lookup against a real DB record was not executed here.
- No browser screenshot capture tool was run in this environment. (UI should be visually checked in a running app; see manual checklist below.)

## 9. Manual QA checklist (for runtime environment)

1. Open homepage; confirm tracking section appears immediately after hero.
2. Submit empty value -> validation message.
3. Enter valid reference and press button / Enter -> navigates to `/track?tracking=...`.
4. Confirm input is prefilled and lookup auto-runs.
5. Valid ref with real DB record -> overview, progress, timeline, route/map (if coords), package/parties shown.
6. Unknown ref -> not-found state, ref preserved.
7. Invalid/empty on track page -> validation.
8. Stop API / simulate network failure -> error state + Retry.
9. Check desktop/tablet/mobile widths for overflow/alignment.
10. Confirm existing nav/footer/contact/quote routes still work.

## 10. Files changed

- `public/src/sections/home/HomeSections.tsx` (added homepage `HomeTracking` section)
- `public/src/pages/HomePage.tsx` (placed tracking section immediately after hero)
- `public/src/pages/TrackingPage.tsx` (redesigned tracking page)
- `public/src/styles/premium.css` (homepage tracking + tracking page styles)
- `GTN_TRACKING_EXPERIENCE_COMPLETION_REPORT.md` (this report)

## Outstanding limitations / notes

- End-to-end runtime verification against a live GTN DB record was not executed in this CLI session (no DB connection started). The UI is wired to the existing real public tracking endpoint and payload.
- Public shipment documents/invoices are not displayed because no public-safe document endpoint was found; adding them would require a careful backend allowlisted endpoint and access rules.
- Map renders only when published tracking events include coordinates (`hasMapData`).
