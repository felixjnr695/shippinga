-- Complete shipment detail: structured addresses, package dimensions, special
-- handling, customs/declared-value disclosure and estimated delivery.
ALTER TABLE shipments
  ADD COLUMN sender_city VARCHAR(120) NULL AFTER sender_address,
  ADD COLUMN sender_region VARCHAR(120) NULL AFTER sender_city,
  ADD COLUMN sender_postal_code VARCHAR(40) NULL AFTER sender_region,
  ADD COLUMN sender_country VARCHAR(120) NULL AFTER sender_postal_code,
  ADD COLUMN recipient_city VARCHAR(120) NULL AFTER recipient_address,
  ADD COLUMN recipient_region VARCHAR(120) NULL AFTER recipient_city,
  ADD COLUMN recipient_postal_code VARCHAR(40) NULL AFTER recipient_region,
  ADD COLUMN recipient_country VARCHAR(120) NULL AFTER recipient_postal_code,
  ADD COLUMN estimated_delivery_date DATE NULL AFTER destination,
  ADD COLUMN package_length_cm DECIMAL(10,2) NULL AFTER weight_kg,
  ADD COLUMN package_width_cm DECIMAL(10,2) NULL AFTER package_length_cm,
  ADD COLUMN package_height_cm DECIMAL(10,2) NULL AFTER package_width_cm,
  ADD COLUMN special_handling TEXT NULL AFTER package_height_cm,
  ADD COLUMN customs_info TEXT NULL AFTER special_handling,
  ADD COLUMN declared_value DECIMAL(14,2) NULL AFTER customs_info,
  ADD COLUMN declared_value_currency CHAR(3) NULL AFTER declared_value,
  ADD COLUMN show_declared_value TINYINT(1) NOT NULL DEFAULT 0 AFTER declared_value_currency;
