DELETE rp FROM role_permissions rp
JOIN roles r ON r.id = rp.role_id
WHERE r.`key` IN ('super_admin', 'admin');
DELETE FROM system_settings WHERE `key` IN ('company_name','company_website','default_currency','invoice_terms','default_tax_rate');
DELETE FROM permissions WHERE `key` IN (
  'shipments.read','shipments.write','invoices.read','invoices.write','payments.read','payments.write',
  'receipts.read','receipts.write','quotes.read','quotes.write','enquiries.read','enquiries.write',
  'customers.read','customers.write','emails.read','emails.send','users.manage','audit.read','settings.manage'
);
DELETE FROM roles WHERE `key` IN ('super_admin','admin');
