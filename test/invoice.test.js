const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');

function mixedSlabOrder() {
  // Match the checkout route's saved line shape, which carries HSN without gstRate.
  return {
    id: 1001,
    date: '15/11/2026',
    customer: 'Walk-in',
    status: 'completed',
    coupon: 'SAVE10',
    items: [
      { id: 1, sku: 'RICE', name: 'Rice', hsn: '1006', price: 500, qty: 2 },
      { id: 2, sku: 'GHEE', name: 'Ghee', hsn: '0405', price: 1000, qty: 1 }
    ],
    subtotal: 2000,
    discount: 150,
    tax: 157.25,
    total: 2007.25
  };
}

test('checkout caps SAVE10 and apportions it before applying each HSN slab', () => {
  const { items, coupon } = mixedSlabOrder();
  const { lines, ...totals } = pricing.computeTotals(items, coupon);

  assert.deepEqual(totals, {
    subtotal: 2000, discount: 150, taxable: 1850, tax: 157.25,
    cgst: 78.63, sgst: 78.62, total: 2007.25
  });
  assert.deepEqual(lines.map(({ gstPercent, discount, taxable, tax }) => ({
    gstPercent, discount, taxable, tax
  })), [
    { gstPercent: 5, discount: 75, taxable: 925, tax: 46.25 },
    { gstPercent: 12, discount: 75, taxable: 925, tax: 111 }
  ]);
});

test('invoice preserves a saved discount even when the coupon is unavailable', () => {
  const order = { ...mixedSlabOrder(), coupon: 'RETIRED' };
  const { rows, discount, tax, total } = invoice.computeInvoiceFigures(order);

  assert.equal(discount, 150);
  assert.equal(tax, 157.25);
  assert.equal(total, 2007.25);
  assert.deepEqual(rows.map(({ lineTax }) => lineTax), [46.25, 111]);
});

test('invoice applies flat coupons before GST with an explicit line rate', () => {
  const items = [{ name: 'Rice', price: 500, qty: 1, gstRate: 5 }];
  const billed = pricing.computeTotals(items, 'FLAT50');
  const { rows, ...figures } = invoice.computeInvoiceFigures({ items, coupon: 'FLAT50' });

  assert.equal(billed.tax, 22.5);
  assert.equal(billed.total, 472.5);
  assert.deepEqual(figures, {
    subtotal: 500, discount: 50, tax: 22.5, cgst: 11.25, sgst: 11.25, total: 472.5
  });
  assert.equal(rows[0].gstPercent, 5);
  assert.equal(rows[0].lineTax, 22.5);
});

test('invoice honors an explicit zero GST rate', () => {
  const items = [{ name: 'Exempt item', price: 100, qty: 1, gstRate: 0 }];
  const figures = invoice.computeInvoiceFigures({ items });

  assert.equal(pricing.computeTotals(items).tax, 0);
  assert.equal(figures.rows[0].gstPercent, 0);
  assert.equal(figures.tax, 0);
  assert.equal(figures.total, 100);
});

test('invoice sums rounded line GST the same way as checkout', () => {
  const items = [
    { name: 'First item', price: 0.03, qty: 1 },
    { name: 'Second item', price: 0.03, qty: 1 }
  ];
  const figures = invoice.computeInvoiceFigures({ items });

  assert.deepEqual(figures.rows.map(({ lineTax }) => lineTax), [0.01, 0.01]);
  assert.equal(pricing.computeTotals(items).tax, 0.02);
  assert.equal(figures.tax, 0.02);
  assert.equal(figures.cgst, 0.01);
  assert.equal(figures.sgst, 0.01);
});

test('invoice HTML shows billed GST, its split, and the billed total', () => {
  const html = invoice.render(mixedSlabOrder());

  assert.ok(html.includes('CGST</td><td class="r">₹78.63'));
  assert.ok(html.includes('SGST</td><td class="r">₹78.62'));
  assert.ok(html.includes('CGST + SGST (Total GST)</td><td class="r">₹157.25'));
  assert.ok(html.includes('Invoice Total</td><td class="r">₹2007.25'));
  assert.ok(!html.includes('Accountant Reconciliation Notice'));
});

test('GST reconciliation compares invoice figures with stored figures and skips cancelled orders', () => {
  const order = mixedSlabOrder();
  const cancelled = { ...order, id: 1002, status: 'cancelled' };
  const result = reports.getGstReconciliation({ orders: [order, cancelled] });

  assert.deepEqual(result, {
    totalChecked: 1,
    mismatchCount: 0,
    totalDelta: 0,
    rows: [{
      orderId: 1001,
      date: '15/11/2026',
      customer: 'Walk-in',
      coupon: 'SAVE10',
      ledgerSubtotal: 2000,
      ledgerDiscount: 150,
      ledgerTax: 157.25,
      ledgerTotal: 2007.25,
      invoiceDiscount: 150,
      invoiceTax: 157.25,
      invoiceTotal: 2007.25,
      delta: 0,
      matched: true
    }]
  });
});

test('a tax-only discrepancy is flagged while the invoice retains billed figures', () => {
  const order = { ...mixedSlabOrder(), tax: 160 };
  const result = reports.getGstReconciliation({ orders: [order] });
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(result.mismatchCount, 1);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].matched, false);
  assert.equal(figures.tax, 160);
  assert.equal(figures.total, 2007.25);
  assert.ok(invoice.render(order).includes('Accountant Reconciliation Notice'));
});

test('invoice uses the billed totals and the checkout GST breakdown', () => {
  const order = mixedSlabOrder();
  const { rows, ...figures } = invoice.computeInvoiceFigures(order);

  assert.deepEqual(figures, {
    subtotal: 2000, discount: 150, tax: 157.25, cgst: 78.63, sgst: 78.62, total: 2007.25
  });
  assert.deepEqual(rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 5, lineTax: 46.25 },
    { gstPercent: 12, lineTax: 111 }
  ]);
});
