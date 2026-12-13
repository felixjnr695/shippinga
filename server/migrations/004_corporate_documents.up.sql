-- Corporate identity / document reference hardening
-- 1) Non-sequential customer-facing payment reference
ALTER TABLE payments
  ADD COLUMN payment_reference VARCHAR(40) NULL AFTER id;

-- 2) Backfill payment references for existing records (idempotent-ish; unique index added after)
UPDATE payments
SET payment_reference = CONCAT('GTN-PAY-', UPPER(SUBSTRING(REPLACE(UUID(), '-', ''), 1, 10)))
WHERE payment_reference IS NULL OR payment_reference = '';

-- 3) Backfill legacy sequential invoice/receipt references to branded non-sequential references.
--    Existing records remain accessible by internal ID; references become non-sequential.
UPDATE invoices
SET invoice_number = CONCAT('GTN-INV-', UPPER(SUBSTRING(REPLACE(UUID(), '-', ''), 1, 10)))
WHERE invoice_number REGEXP '^INV-[0-9]{4}-[0-9]+$';

UPDATE receipts
SET receipt_number = CONCAT('GTN-RCP-', UPPER(SUBSTRING(REPLACE(UUID(), '-', ''), 1, 10)))
WHERE receipt_number REGEXP '^RCT-[0-9]{4}-[0-9]+$';

-- 4) Ensure payment references are unique and required for new rows.
ALTER TABLE payments
  MODIFY COLUMN payment_reference VARCHAR(40) NOT NULL,
  ADD UNIQUE KEY uq_payments_reference (payment_reference);

-- 5) Helpful lookup index for admin search/display.
CREATE INDEX idx_payments_reference ON payments (payment_reference);
