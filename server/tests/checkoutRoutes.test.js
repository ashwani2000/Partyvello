import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import request from 'supertest';

process.env.RAZORPAY_KEY_ID = 'rzp_test_checkout';
process.env.RAZORPAY_KEY_SECRET = 'checkout-test-secret';
process.env.RAZORPAY_MODE = 'test';
process.env.SELLER_NAME = 'PartyVello Test';
process.env.SELLER_ADDRESS = '1 Test Street';
process.env.SELLER_STATE = 'Uttar Pradesh';
process.env.SELLER_POSTAL_CODE = '201009';
process.env.SELLER_GSTIN = '09ABCDE1234F1Z5';
process.env.INVOICE_PREFIX = 'PV';
process.env.GST_REVERSE_CHARGE_APPLICABLE = 'no';

const { default: app } = await import('../src/app.js');
const { appData } = await import('../src/utils/store.js');

test('authenticated checkout creates and verifies a Razorpay order before issuing its invoice', async () => {
  const product = appData.products.find((item) => item.available !== false && item.stock >= 2 && item.wholesalePrice > 0);
  assert.ok(product, 'demo catalog should contain an available product');
  process.env.GST_PRODUCT_TAX_MAP_JSON = JSON.stringify({
    [product.sku]: { hsnCode: '950300', unitOfMeasure: 'NOS', gstRate: 18 },
  });

  const email = `checkout-${Date.now()}@example.com`;
  const registration = await request(app)
    .post('/api/auth/register')
    .send({
      role: 'retailer',
      fullName: 'Checkout Test',
      email,
      password: 'Checkout@123',
    })
    .expect(201);
  const token = registration.body.token;
  const payload = {
    items: [{ productId: product.id, quantity: 2, price: 0.01 }],
    customer: {
      fullName: 'Invoice Test Customer',
      email,
      phone: '9876543210',
    },
    shippingAddress: {
      addressLine1: '2 Customer Road',
      city: 'Ghaziabad',
      state: 'Uttar Pradesh',
      postalCode: '201009',
    },
  };

  const quote = await request(app)
    .post('/api/orders/quote')
    .set('Authorization', `Bearer ${token}`)
    .send(payload)
    .expect(200);
  const taxablePaise = Math.round(Number(product.wholesalePrice) * 100) * 2;
  const expectedTaxPaise = Math.round(taxablePaise * 9 / 100) * 2;
  const expectedShippingPaise = Math.round(taxablePaise * 15 / 100);
  const expectedTotalPaise = taxablePaise + expectedTaxPaise + expectedShippingPaise;
  assert.equal(quote.body.quote.total, expectedTotalPaise / 100);
  assert.equal(quote.body.quote.shippingAmount, expectedShippingPaise / 100);

  const originalFetch = globalThis.fetch;
  let razorpayOrderAmount;
  let paymentLookupCount = 0;
  let paymentStatus = 'authorized';
  globalThis.fetch = async (url, options = {}) => {
    if (url === 'https://api.razorpay.com/v1/orders') {
      razorpayOrderAmount = JSON.parse(options.body).amount;
      return {
        ok: true,
        json: async () => ({ id: 'order_test_checkout_1', amount: razorpayOrderAmount, currency: 'INR' }),
      };
    }
    if (url === 'https://api.razorpay.com/v1/payments/pay_test_checkout_1') {
      paymentLookupCount += 1;
      return {
        ok: true,
        json: async () => ({
          id: 'pay_test_checkout_1',
          order_id: 'order_test_checkout_1',
          amount: razorpayOrderAmount,
          currency: 'INR',
          status: paymentStatus,
        }),
      };
    }
    throw new Error(`Unexpected external request: ${url}`);
  };

  try {
    const paymentOrder = await request(app)
      .post('/api/orders/payment/order')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)
      .expect(201);
    assert.equal(paymentOrder.body.amount, expectedTotalPaise);
    assert.equal(paymentOrder.body.keyId, 'rzp_test_checkout');

    const razorpayPaymentId = 'pay_test_checkout_1';
    const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${paymentOrder.body.razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    const verificationBody = {
      orderId: paymentOrder.body.orderId,
      razorpay_order_id: paymentOrder.body.razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: signature,
    };

    await request(app)
      .post('/api/orders/payment/verify')
      .set('Authorization', `Bearer ${token}`)
      .send(verificationBody)
      .expect(409);
    await request(app)
      .get(`/api/orders/${paymentOrder.body.orderId}/invoice`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    paymentStatus = 'captured';
    const verification = await request(app)
      .post('/api/orders/payment/verify')
      .set('Authorization', `Bearer ${token}`)
      .send(verificationBody)
      .expect(200);
    assert.equal(verification.body.invoice.items[0].quantity, 2);
    assert.equal(verification.body.invoice.total, expectedTotalPaise / 100);
    assert.equal(verification.body.invoice.shippingAmount, expectedShippingPaise / 100);
    assert.match(verification.body.invoice.invoiceNumber, /^PV\/\d{2}-\d{2}\/\d{6}$/);

    const repeatVerification = await request(app)
      .post('/api/orders/payment/verify')
      .set('Authorization', `Bearer ${token}`)
      .send(verificationBody)
      .expect(200);
    assert.equal(repeatVerification.body.invoice.invoiceNumber, verification.body.invoice.invoiceNumber);
    assert.equal(paymentLookupCount, 2);

    const invoice = await request(app)
      .get(`/api/orders/${paymentOrder.body.orderId}/invoice`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    assert.equal(invoice.body.invoice.payment.paymentId, razorpayPaymentId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
