const test = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('../lib/inventory');
const store = require('../lib/store');
const orderRouter = require('../routes/orders');

function postInMemory(t, db, url, body) {
  const read = t.mock.method(store, 'read', () => structuredClone(db));
  const write = t.mock.method(store, 'write', () => {});
  let status = 200;
  let payload;

  orderRouter.handle({ method: 'POST', url, body }, {
    status(code) {
      status = code;
      return this;
    },
    json(value) {
      payload = value;
    }
  }, (error) => {
    if (error) throw error;
    assert.fail('Expected the order router to handle ' + url);
  });

  assert.equal(read.mock.callCount(), 1);
  return {
    status,
    payload,
    writes: write.mock.calls.map(({ arguments: [snapshot] }) => snapshot)
  };
}

function saleFixture() {
  return {
    products: [
      { id: 6, sku: 'DRY-001', name: 'Ghee', price: 450, stock: 1, reserved: 0 },
      { id: 11, sku: 'SPC-001', name: 'Spice', price: 100, stock: 4, reserved: 3 },
      { id: 4, sku: 'OIL-001', name: 'Oil', price: 190, stock: 22, reserved: 4 }
    ],
    orders: [],
    nextOrderId: 1008
  };
}

function pendingOrderFixture() {
  const db = saleFixture();
  db.orders.push({
    id: 1007,
    status: 'pending',
    paymentMode: 'khata',
    customerId: 1,
    total: 1000,
    items: [{ id: 6, qty: 2 }, { id: 4, qty: 2 }]
  });
  db.customers = [{ id: 1, totalBilled: 1500, balance: 1500 }];
  return db;
}

test('sellable stock subtracts reserved units and floors at zero', () => {
  assert.equal(inventory.getSellableStock({ stock: 4, reserved: 3 }), 1);
  assert.equal(inventory.getSellableStock({ stock: 1, reserved: 0 }), 1);
  assert.equal(inventory.getSellableStock({ stock: 2, reserved: 3 }), 0);
});

test('ordering more than the sellable quantity returns 409 without saving', (t) => {
  const result = postInMemory(t, saleFixture(), '/orders', { items: [{ id: 11, qty: 2 }] });

  assert.equal(result.status, 409);
  assert.equal(result.payload.error, 'Spice is out of stock (1 sellable available)');
  assert.deepEqual(result.writes, []);
});

test('ordering fewer than the sellable units saves the order and deducts physical stock', (t) => {
  const result = postInMemory(t, saleFixture(), '/orders', { items: [{ id: 4, qty: 17 }] });

  assert.equal(result.status, 201);
  assert.equal(result.payload.status, 'completed');
  assert.equal(result.payload.items[0].id, 4);
  assert.equal(result.payload.items[0].qty, 17);
  assert.equal(result.writes.length, 1);
  const [saved] = result.writes;
  const oil = saved.products.find(({ id }) => id === 4);
  assert.equal(oil.stock, 5);
  assert.equal(oil.reserved, 4);
  assert.equal(inventory.getSellableStock(oil), 1);
  assert.deepEqual(saved.orders, [result.payload]);
});

test('cancelling pending order #1007 saves the status and reverses the khata debit', (t) => {
  const result = postInMemory(t, pendingOrderFixture(), '/orders/1007/cancel', { reason: 'Test cancellation' });

  assert.equal(result.status, 200);
  assert.equal(result.payload.status, 'cancelled');
  assert.equal(result.payload.cancelReason, 'Test cancellation');
  assert.match(result.payload.cancelledAt, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.equal(result.writes.length, 1);
  const [saved] = result.writes;
  assert.deepEqual(saved.orders, [result.payload]);
  assert.equal(saved.customers[0].totalBilled, 500);
  assert.equal(saved.customers[0].balance, 500);
});

test('repeated cancellation is rejected without restoring stock or reversing credit twice', (t) => {
  const db = pendingOrderFixture();
  const first = postInMemory(t, db, '/orders/1007/cancel', {});
  assert.equal(first.status, 200);
  assert.equal(first.writes.length, 1);
  const [saved] = first.writes;
  const restored = structuredClone(saved);
  assert.deepEqual(restored.products.map(({ stock, reserved }) => [stock, reserved]), [[3, 0], [4, 3], [24, 4]]);
  assert.equal(restored.customers[0].totalBilled, 500);

  t.mock.restoreAll();
  const second = postInMemory(t, saved, '/orders/1007/cancel', {});

  assert.equal(second.status, 400);
  assert.equal(second.payload.error, 'Order #1007 is already cancelled');
  assert.deepEqual(second.writes, []);
  assert.deepEqual(saved, restored);
});

for (const { id, sku, stock, reserved } of saleFixture().products.slice(0, 2)) {
  test('regression: ordering the exact sellable quantity of ' + sku + ' protects reservations', (t) => {
    const result = postInMemory(t, saleFixture(), '/orders', { items: [{ id, qty: 1 }] });

    assert.equal(result.status, 201);
    assert.equal(result.writes.length, 1);
    const product = result.writes[0].products.find((item) => item.id === id);
    assert.equal(product.stock, stock - 1);
    assert.equal(product.reserved, reserved);
    assert.equal(inventory.getSellableStock(product), 0);
  });
}

test('regression: duplicate lines cannot sell more than the total sellable quantity', (t) => {
  const result = postInMemory(t, saleFixture(), '/orders', {
    items: [{ id: 4, qty: 10 }, { id: 4, qty: 9 }]
  });

  assert.equal(result.status, 409);
  assert.deepEqual(result.writes, []);
});

test('regression: cancelling #1007 restores only the purchased physical units', (t) => {
  const result = postInMemory(t, pendingOrderFixture(), '/orders/1007/cancel', {});

  assert.equal(result.status, 200);
  assert.equal(result.payload.status, 'cancelled');
  assert.equal(result.writes.length, 1);
  assert.deepEqual(result.writes[0].products.map(({ sku, stock, reserved }) => [sku, stock, reserved]), [
    ['DRY-001', 3, 0],
    ['SPC-001', 4, 3],
    ['OIL-001', 24, 4]
  ]);
});

test('a completed order with duplicate lines can use exactly the sellable stock and be cancelled', (t) => {
  const db = saleFixture();
  const result = postInMemory(t, db, '/orders', {
    items: [{ id: 4, qty: 10 }, { id: 4, qty: 8 }]
  });

  assert.equal(result.status, 201);
  assert.equal(result.payload.status, 'completed');
  assert.equal(result.writes.length, 1);
  const [saved] = result.writes;
  const oil = saved.products.find(({ id }) => id === 4);
  assert.equal(oil.stock, 4);
  assert.equal(oil.reserved, 4);

  t.mock.restoreAll();
  const cancelled = postInMemory(t, saved, '/orders/' + result.payload.id + '/cancel', {});

  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.payload.status, 'cancelled');
  assert.equal(cancelled.writes.length, 1);
  assert.deepEqual(cancelled.writes[0].products, db.products);
});
