import { Router } from 'express';
import { asyncHandler } from '../lib/errors';
import { query, queryOne } from '../db/pool';
import { formatCents, parseCents } from '../lib/money';
import { toDateOnly } from '../lib/datetime';
import { refreshOverdueInvoices } from './invoices';

const router = Router();

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    await refreshOverdueInvoices();
    const from = req.query.from ? toDateOnly(req.query.from) : null;
    const to = req.query.to ? toDateOnly(req.query.to) : null;

    const statusRows = await query<{ status: string; n: number }>(
      'SELECT status, COUNT(*) AS n FROM shipments WHERE archived_at IS NULL GROUP BY status',
    );
    const byStatus: Record<string, number> = {};
    let shipmentTotal = 0;
    for (const r of statusRows) {
      byStatus[r.status] = Number(r.n);
      shipmentTotal += Number(r.n);
    }
    const inTransitStatuses = ['picked_up', 'in_transit', 'at_facility', 'customs_processing', 'out_for_delivery'];
    const inTransit = inTransitStatuses.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
    const delivered = byStatus.delivered || 0;
    const exceptions = (byStatus.exception || 0) + (byStatus.on_hold || 0);

    let createdInRange = shipmentTotal;
    if (from || to) {
      const conditions: string[] = ['archived_at IS NULL'];
      const params: unknown[] = [];
      if (from) {
        conditions.push('created_at >= ?');
        params.push(`${from} 00:00:00`);
      }
      if (to) {
        conditions.push('created_at <= ?');
        params.push(`${to} 23:59:59`);
      }
      const row = await queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM shipments WHERE ${conditions.join(' AND ')}`, params);
      createdInRange = Number(row?.n ?? 0);
    }

    const quoteTotal = Number((await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM quote_requests'))?.n ?? 0);
    const quoteNew = Number((await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM quote_requests WHERE status = 'new'"))?.n ?? 0);
    const enquiryTotal = Number((await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM contact_enquiries'))?.n ?? 0);
    const enquiryNew = Number((await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM contact_enquiries WHERE status = 'new'"))?.n ?? 0);

    const outstandingRow = await queryOne<{ total: string }>(
      "SELECT COALESCE(SUM(total - amount_paid), 0) AS total FROM invoices WHERE status IN ('issued','partially_paid','overdue')",
    );
    const outstandingInvoiceCount = Number(
      (await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM invoices WHERE status IN ('issued','partially_paid','overdue') AND total > amount_paid"))?.n ?? 0,
    );
    const partiallyPaidCount = Number((await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM invoices WHERE status = 'partially_paid'"))?.n ?? 0);
    const overdueCount = Number((await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM invoices WHERE status = 'overdue'"))?.n ?? 0);
    const invoiceTotalCount = Number((await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM invoices'))?.n ?? 0);

    const paidTotalRow = await queryOne<{ total: string }>("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'confirmed'");
    let paidInRangeRow: { total: string } | null = null;
    if (from || to) {
      const conditions = ["status = 'confirmed'"];
      const params: unknown[] = [];
      if (from) {
        conditions.push('received_date >= ?');
        params.push(from);
      }
      if (to) {
        conditions.push('received_date <= ?');
        params.push(to);
      }
      paidInRangeRow = await queryOne<{ total: string }>(`SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE ${conditions.join(' AND ')}`, params);
    }

    const recentMovements = await query<Record<string, any>>(
      `SELECT e.id, e.status, e.title, e.event_at, e.location_name, e.is_public, e.is_active, s.tracking_reference, s.id AS shipment_id
       FROM tracking_events e JOIN shipments s ON s.id = e.shipment_id
       WHERE e.is_active = 1 ORDER BY e.event_at DESC, e.id DESC LIMIT 8`,
    );
    const recentActivity = await query<Record<string, any>>(
      'SELECT id, actor_email, action, entity_type, entity_id, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 10',
    );
    const recentShipments = await query<Record<string, any>>(
      'SELECT id, tracking_reference, status, origin, destination, created_at FROM shipments WHERE archived_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 5',
    );

    res.json({
      range: { from, to },
      shipments: {
        total: shipmentTotal,
        createdInRange,
        inTransit,
        delivered,
        exceptions,
        byStatus,
      },
      quotes: { total: quoteTotal, new: quoteNew },
      enquiries: { total: enquiryTotal, new: enquiryNew },
      financial: {
        outstandingTotal: formatCents(parseCents(outstandingRow?.total ?? '0')),
        outstandingInvoiceCount,
        partiallyPaidCount,
        overdueCount,
        invoiceTotalCount,
        paidTotal: formatCents(parseCents(paidTotalRow?.total ?? '0')),
        paidInRange: paidInRangeRow ? formatCents(parseCents(paidInRangeRow.total)) : null,
      },
      recentMovements: recentMovements.map((m) => ({
        id: Number(m.id),
        status: m.status,
        title: m.title,
        eventAt: m.event_at,
        locationName: m.location_name,
        isPublic: Boolean(Number(m.is_public)),
        trackingReference: m.tracking_reference,
        shipmentId: Number(m.shipment_id),
      })),
      recentActivity: recentActivity.map((a) => ({
        id: Number(a.id),
        actorEmail: a.actor_email,
        action: a.action,
        entityType: a.entity_type,
        entityId: a.entity_id === null ? null : Number(a.entity_id),
        createdAt: a.created_at,
      })),
      recentShipments: recentShipments.map((s) => ({
        id: Number(s.id),
        trackingReference: s.tracking_reference,
        status: s.status,
        origin: s.origin,
        destination: s.destination,
        createdAt: s.created_at,
      })),
      generatedAt: new Date().toISOString(),
    });
  }),
);

export default router;
