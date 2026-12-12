-- Seed roles, permissions and default (non-sensitive) system settings.

INSERT INTO roles (`key`, name, description) VALUES
  ('super_admin', 'Super Admin', 'Full platform access including users, settings and audit history.'),
  ('admin', 'Admin', 'Operational access to shipments, tracking, invoices, payments, receipts, quotes and enquiries.')
ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description);

INSERT INTO permissions (`key`, description) VALUES
  ('shipments.read', 'View shipments and tracking history'),
  ('shipments.write', 'Create and edit shipments, tracking events and notes'),
  ('invoices.read', 'View invoices'),
  ('invoices.write', 'Create, issue and void invoices'),
  ('payments.read', 'View payments and balances'),
  ('payments.write', 'Record and reverse payments'),
  ('receipts.read', 'View receipts'),
  ('receipts.write', 'Generate and email receipts'),
  ('quotes.read', 'View quote requests'),
  ('quotes.write', 'Manage quote requests and convert to shipments'),
  ('enquiries.read', 'View contact enquiries'),
  ('enquiries.write', 'Manage contact enquiries'),
  ('customers.read', 'View customers'),
  ('customers.write', 'Create and edit customers'),
  ('emails.read', 'View email history'),
  ('emails.send', 'Send customer emails'),
  ('users.manage', 'Create and manage admin accounts'),
  ('audit.read', 'View audit history'),
  ('settings.manage', 'Manage protected system settings')
ON DUPLICATE KEY UPDATE description = VALUES(description);

-- Super Admin gets every permission.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.`key` = 'super_admin';

-- Admin gets every permission except staff management, audit and protected settings.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.`key` = 'admin' AND p.`key` NOT IN ('users.manage', 'audit.read', 'settings.manage');

-- Settings are managed only by Super Admins. is_protected marks values that must
-- never be exposed on the public site; these defaults are all safe to display.
INSERT INTO system_settings (`key`, value, is_protected) VALUES
  ('company_name', 'Global Transport Network', 0),
  ('company_website', 'https://globaltransportnetwork.org', 0),
  ('default_currency', 'USD', 0),
  ('invoice_terms', 'Payment due within 14 days of the invoice date.', 0),
  ('default_tax_rate', '0', 0)
ON DUPLICATE KEY UPDATE `key` = VALUES(`key`);
