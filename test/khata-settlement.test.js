const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../lib/ledger');

function khataFixture() {
  return {
    customers: [{
      id: 1,
      name: 'Fixture customer',
      openingBalance: 450,
      totalBilled: 1982.01,
      totalSettled: 1200,
      balance: 1232.01
    }],
    settlements: [],
    nextSettlementId: 501
  };
}

test('a numeric Khata settlement updates total settled and balance due', () => {
  const db = khataFixture();
  const result = ledger.recordSettlement(db, 1, 500, 'cash', 'Part payment');

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
  assert.equal(result.settlement.amount, 500);
  assert.equal(result.settlement.mode, 'cash');
  assert.equal(result.settlement.note, 'Part payment');
  assert.deepEqual(db.settlements, [result.settlement]);
  assert.equal(ledger.listCustomers(db)[0].balance, 732.01);
});

test('multiple numeric settlements accumulate and are listed newest first', () => {
  const db = khataFixture();
  const first = ledger.recordSettlement(db, 1, 500.25);
  const second = ledger.recordSettlement(db, 1, 25.50);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.customer.totalSettled, 1725.75);
  assert.equal(second.customer.balance, 706.26);
  assert.deepEqual(db.settlements.map(({ id, amount }) => [id, amount]), [
    [502, 25.50],
    [501, 500.25]
  ]);
  assert.equal(db.nextSettlementId, 503);
});

test('missing, zero, and negative settlements are rejected without ledger changes', () => {
  const db = khataFixture();

  for (const amount of [undefined, null, '', '  ', 0, '0', -5, '-5', NaN]) {
    assert.deepEqual(ledger.recordSettlement(db, 1, amount), {
      ok: false,
      error: 'Settlement amount must be greater than zero'
    });
    assert.deepEqual(db, khataFixture());
  }
});

test('settling an unknown customer leaves the ledger unchanged', () => {
  const db = khataFixture();

  assert.deepEqual(ledger.recordSettlement(db, 999, 500), {
    ok: false,
    error: 'Customer not found'
  });
  assert.deepEqual(db, khataFixture());
});

test('regression: a 500 settlement from the form adds numerically', () => {
  const db = khataFixture();
  const result = ledger.recordSettlement(db, 1, '500');

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
  assert.equal(result.settlement.amount, 500);
  assert.equal(ledger.listCustomers(db)[0].balance, 732.01);
});

test('regression: string and numeric settlements accumulate without concatenation', () => {
  const db = khataFixture();
  assert.equal(ledger.recordSettlement(db, 1, '500').ok, true);
  const result = ledger.recordSettlement(db, 1, 25.25);

  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1725.25);
  assert.equal(result.customer.balance, 706.76);
  assert.deepEqual(db.settlements.map(({ amount }) => amount), [25.25, 500]);
});

for (const [description, amount] of [
  ['a nonnumeric string', 'invalid'],
  ['a positive infinite number', Infinity],
  ['a positive infinite string', 'Infinity'],
  ['a boolean', true],
  ['an array', [5]]
]) {
  test('regression: ' + description + ' cannot change the ledger', () => {
    const db = khataFixture();

    assert.equal(ledger.recordSettlement(db, 1, amount).ok, false);
    assert.deepEqual(db, khataFixture());
  });
}

test('sub-paise payments and finite payments that would overflow leave the ledger unchanged', () => {
  const db = khataFixture();

  assert.equal(ledger.recordSettlement(db, 1, '0.001').ok, false);
  assert.equal(ledger.recordSettlement(db, 1, Number.MAX_VALUE).ok, false);
  assert.deepEqual(db, khataFixture());
});
