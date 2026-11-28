const test = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../lib/orders');

function historyFixture() {
  return {
    orders: [
      { id: 1001, date: '28/12/2021' },
      { id: 1004, date: '30/01/2022' },
      { id: 1008, date: '15/03/2022' }
    ]
  };
}

function orderIds(db, filters) {
  return orders.list(db, filters).map((order) => order.id);
}

test('order history sorts different days newest first within one month', () => {
  const db = {
    orders: [
      { id: 1, date: '02/03/2022' },
      { id: 2, date: '21/03/2022' },
      { id: 3, date: '15/03/2022' }
    ]
  };

  assert.deepEqual(orderIds(db), [2, 3, 1]);
  assert.deepEqual(db.orders.map((order) => order.id), [1, 2, 3]);
});

test('date filters include the start and end dates within one month', () => {
  const db = {
    orders: [
      { id: 1, date: '08/03/2022' },
      { id: 2, date: '09/03/2022' },
      { id: 3, date: '15/03/2022' },
      { id: 4, date: '16/03/2022' }
    ]
  };

  assert.deepEqual(orderIds(db, { from: '2022-03-09' }), [4, 3, 2]);
  assert.deepEqual(orderIds(db, { to: '15/03/2022' }), [3, 2, 1]);
  assert.deepEqual(orderIds(db, { from: '2022-03-09', to: '15/03/2022' }), [3, 2]);
});

test('date filtering returns an empty list when no order matches', () => {
  const db = { orders: [{ id: 1, date: '15/03/2022' }] };

  assert.deepEqual(orderIds(db, { from: '2022-03-16', to: '2022-03-31' }), []);
});

test('regression: order history shows newest dates first across months and years', () => {
  assert.deepEqual(orderIds(historyFixture()), [1008, 1004, 1001]);
});

test('regression: cross-year filtering keeps both calendar boundaries', () => {
  const filters = { from: '2021-12-28', to: '2022-03-15' };

  assert.deepEqual(orderIds(historyFixture(), filters), [1008, 1004, 1001]);
});

test('regression: a March date range excludes January and December orders', () => {
  const filters = { from: '2022-03-01', to: '2022-03-31' };

  assert.deepEqual(orderIds(historyFixture(), filters), [1008]);
});

test('same-day orders sort by descending ID even when the date formats differ', () => {
  const db = {
    orders: [
      { id: 10, date: '15/03/2022' },
      { id: 12, date: '2022-03-15' },
      { id: 11, date: '15/03/2022' }
    ]
  };

  assert.deepEqual(orderIds(db, { from: '2022-03-15', to: '15/03/2022' }), [12, 11, 10]);
});

test('impossible and reversed date ranges return no orders', () => {
  const db = historyFixture();

  assert.deepEqual(orderIds(db, { from: '2022-02-30' }), []);
  assert.deepEqual(orderIds(db, { from: '2022-03-15', to: '2022-01-30' }), []);
});
