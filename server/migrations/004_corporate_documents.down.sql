DROP INDEX idx_payments_reference ON payments;
ALTER TABLE payments
  DROP INDEX uq_payments_reference,
  DROP COLUMN payment_reference;
-- Invoice/receipt reference backfill is not reversed (would reintroduce sequential IDs).
