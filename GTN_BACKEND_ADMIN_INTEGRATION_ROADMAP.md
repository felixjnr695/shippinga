# GTN Backend/Admin Integration Roadmap

## 0. Baseline (completed)
- Confirmed repo/branch: `shippinga`, `main`, prior commit `597a202`.
- Read prompt and inspected public/admin/server/migrations/docs.
- No sibling repos accessed; no secrets modified/committed.

## 1. Architecture map (completed)
- Public (Vite/React): `/track` uses `publicApi.tracking` -> `GET /api/public/tracking/:reference`.
- Admin (Vite/React): session+CSRF auth; shipment create/detail/events use `/api/shipments*`.
- Server (Express/MySQL): `/api/public` + guarded `/api/*` with auth/password-current/CSRF/permission guards.
- DB: MySQL/MariaDB schema via migrations `001`-`003` (users/roles/sessions/customers/shipments/tracking_events/invoices/payments/receipts/quotes/enquiries/audit/settings etc.).

## 2. Connection/config verification (completed)
- Verified env-driven DB config/pool (`server/src/config.ts`, `db/pool.ts`), health endpoint DB check.
- Confirmed local MariaDB `gtn` reachable and migrations applied.
- Identified missing runtime env as deployment blocker (no credentials invented).

## 3. Critical tracking path (completed/verified locally)
- Start API against safe local DB.
- Auth as admin.
- Create shipment -> persisted with tracking reference.
- Add public tracking event.
- Public tracking lookup returns correct masked/public-safe payload.
- Update status in admin -> public tracking reflects change.
- Unknown reference returns 404 safe error.
- Clean up temporary test data; restore admin password hash.

## 4. Admin module audit (completed code+API smoke)
- Auth/session/CSRF/password gate: verified by code + login smoke.
- Shipments/events/notes/financials: verified by API flow.
- Customers/quotes/enquiries/invoices/payments/receipts/users/audit/settings/emails: route+UI wiring audited; permissions enforced server-side.
- Documented unverified browser/E2E gaps.

## 5. Public forms/API integration (completed)
- Verified quote/contact endpoints persist and return references.
- Confirmed tracking UI uses real API, no mock data, no localhost hardcoding in source.

## 6. Security/reliability checks (completed)
- Parameterized SQL, allowlisted public tracking projection, masked contact fields, no internal notes exposed.
- Rate limits, auth lockout, CSRF, permission guards.
- Error handling returns structured API errors.

## 7. Build/test verification (completed)
- Server typecheck pass; server tests: no test files.
- Admin typecheck/build pass.
- Public typecheck/lint/build pass.

## 8. Deployment readiness/docs (completed)
- Confirmed env examples; added frontend env examples (no secrets).
- Reported production requirements (HTTPS/cookies/CORS/proxy/migrations/provisioning).

## 9. Delivery (this stage)
- Commit verified integration report/roadmap/env examples.
- Push to `origin/main`.
- Report hash/result and remaining blockers.
