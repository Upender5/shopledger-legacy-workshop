# Ticket 2: Last sellable unit and cancellation restocking

## Ticket

Checkout must accept an order for exactly the remaining sellable stock, reject orders above that limit, and preserve wholesale reservations. Cancelling an eligible order must restore the physical units deducted at checkout exactly once.

## Characterization results

Before the fix, all eight in-memory characterization tests passed. They established that sellable stock is physical stock minus reserved units, orders below that limit deduct physical stock, and orders above it are rejected. They also captured three incorrect outcomes. Buying the last sellable unit of either DRY-001 or SPC-001 returned HTTP 409, cancelling pending order #1007 changed its status and reversed its khata debit while leaving physical stock unchanged, and retrying the cancellation returned HTTP 400 with stock still unchanged.

## Root causes and fixes

- The stock check rejected quantities equal to the sellable balance and evaluated repeated product lines separately. It now totals requested quantities by product and rejects only totals above sellable stock.
- Cancellation called the wholesale reservation release helper. That helper expects `productId`, while order lines store `id`. It also reduces reserved units. Cancellation now restores physical units by order-line ID while preserving reservations. The existing already-cancelled check still runs before stock or khata changes.

## Regression results

Before the fix, four regression tests failed. The two exact-stock purchases returned 409, duplicate lines exceeding the sellable total returned 201, and cancelling #1007 restored no stock. After the fix, `node --test` passed all 10 tests. The final suite replaces the old incorrect expectations and verifies that repeat cancellation leaves stock and credit unchanged.

HTTP checks in a temporary copy confirmed both exact-stock purchases returned 201, all three SPC-001 reserved units were preserved, and cancelling #1007 restored two units each of DRY-001 and OIL-001. Repeated cancellation was rejected without a second adjustment. The original database hash stayed the same.

## Review findings

Manual review confirmed that orders exceeding available stock, including duplicate lines, returned 409. Unknown products and missing orders returned 400. Rejected requests left stock unchanged. `git diff --check` passed. The change applies to future cancellations. Previously cancelled orders with missing stock adjustments may still need reconciliation.
