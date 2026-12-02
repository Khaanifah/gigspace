// Merakit hasil query penjualan (satu baris per acara x jenis tiket) menjadi laporan
// per acara. Murni fungsi (tanpa akses database) supaya mudah diuji.

const toNumber = (v) => Number(v) || 0;

export function buildSalesReport(rows, year) {
  const byEvent = new Map();

  for (const r of rows) {
    let ev = byEvent.get(r.eventId);
    if (!ev) {
      ev = {
        id: r.eventId,
        title: r.title,
        startsAt: r.startsAt,
        venueName: [r.venueName, r.city].filter(Boolean).join(', '),
        organizerName: r.organizerName,
        tickets: [],
        sold: 0,
        revenue: 0,
      };
      byEvent.set(r.eventId, ev);
    }

    const sold = toNumber(r.sold);
    const revenue = toNumber(r.revenue);
    ev.tickets.push({ id: r.ticketTypeId, name: r.ticketName, quota: toNumber(r.quota), sold, revenue });
    ev.sold += sold;
    ev.revenue += revenue;
  }

  const events = [...byEvent.values()];
  return {
    year,
    events,
    totals: {
      eventCount: events.length,
      sold: events.reduce((sum, e) => sum + e.sold, 0),
      revenue: events.reduce((sum, e) => sum + e.revenue, 0),
    },
  };
}
