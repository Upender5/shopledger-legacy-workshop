# Ticket 3: Order history and Khata settlements

## Ticket

Show order history newest first, include the correct orders in date ranges, and keep Khata payment totals and balances accurate. [Upstream issue #3](https://github.com/SampurnR/shopledger-legacy-workshop/issues/3)

## Read-only analysis and root causes

The browser sends ISO date-picker values to the order route. The order module converted those values to `DD/MM/YYYY` for filtering and compared the stored day-first strings for sorting. Both operations compared the day before the month and year.

The settlement form sends its amount as a string. The customer route passes that value to the ledger, where JavaScript concatenated it to the numeric total settled. Balance subtraction then treated the concatenated string as a number. The settlement entry itself used a numeric amount and the persistence layer wrote both values.

## Characterization and failing regressions

All 14 original in-memory characterization tests passed. They covered sorting, range boundaries and empty results, numeric and string payments, multiple payments, and invalid inputs. Seven expectations captured defects and were replaced with tests for the intended behaviour.

Before application changes, all 10 new regression cases failed. Three covered chronology and date ranges. Two covered a form-submitted payment and cumulative mixed-input payments. Five showed that nonnumeric strings, infinite numbers and strings, booleans, and arrays could be accepted.

## Reproduction and verification

HTTP requests exercised the order list and settlement endpoints in a temporary copy of the running app with dedicated fixture data. The original `data/db.json` hash was unchanged.

| Scenario | Before | After |
| --- | --- | --- |
| Order history | #1004, #1001, #1008 | #1008, #1004, #1001 |
| 28 Dec 2021 through 15 Mar 2022 | Empty | #1008, #1004, #1001, including both endpoints |
| March 2022 | #1004, #1001, #1008 | #1008 |
| Meera’s ₹500 form payment from ₹1,200 settled and ₹1,232.01 due | Settled `"1200500"`, due −₹1,198,067.99 | Settled ₹1,700, due ₹732.01 |

A subsequent numeric ₹25.25 payment brought the settled total to ₹1,725.25 and the balance due to ₹706.76. A follow-up lookup confirmed both persisted values and two payment entries.

## Changes made

- `lib/dates.js` provides a timezone-independent calendar key for valid dates in either supported format.
- `lib/orders.js` uses that key for chronological sorting and inclusive date boundaries. Same-day orders sort by descending order ID.
- `lib/ledger.js` converts numeric strings before addition, validates payments at rupee-and-paise precision, and rejects amounts that would produce nonfinite ledger values before updating the customer or creating a payment entry.

## Final tests and review findings

`node --test` passed all 20 tests, with 8 in `test/order-history.test.js` and 12 in `test/khata-settlement.test.js`. The tests use in-memory fixtures. `git diff --check` passed.

Manual review covered the source diff, both test files, and the settlement persistence path. Ten invalid live payment requests returned HTTP 400. The subsequent lookup confirmed the totals and settlement count remained unchanged. Previously corrupted balances still require reconciliation.
