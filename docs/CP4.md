Fixed the invoice mismatch and verified it through the running app in a temporary copy. The original data/db.json was untouched.

Customer billed total: ₹2,007.25
Invoice before fix: ₹2,124.00
Invoice after fix: ₹2,007.25

Customer billed GST: ₹157.25
Invoice GST before fix: ₹360.00
Invoice GST after fix: ₹157.25

The new regression test failed before the fix on the same figures. After the fix, all 9 tests passed with node --test, and the same live order produced zero reconciliation mismatches.

The invoice displays the saved billed amounts and uses checkout’s pricing logic for the GST breakdown. Reconciliation still checks the saved amounts against a fresh calculation. Historical line rates can only be reconstructed from the saved line data and current tax configuration.

I updated the characterization tests for HSN and capped coupons, flat discounts, zero GST, line rounding, the printed totals and warning, and reconciliation. The checkout baseline stayed unchanged.

/review was unavailable in this session. I reviewed the diff directly, and git diff --check passed.