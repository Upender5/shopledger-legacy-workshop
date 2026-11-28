Added eight node:test characterization tests in test/invoice.test.js. Five are labeled CURRENT BEHAVIOUR and pin the existing GST, coupon, rounding, and reconciliation discrepancies.

One fixture records checkout billing ₹2,007.25 with ₹157.25 GST, while the invoice shows ₹2,124.00 with ₹360.00 GST. The tests verify both sets of figures and the displayed ₹116.75 difference.

node --test passed all eight tests. The tests use only in-memory fixtures. No application code or dependencies changed, and data/db.json was never accessed.