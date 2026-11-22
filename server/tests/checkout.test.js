import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  buildCheckoutQuote,
  formatInvoiceNumber,
  getFinancialYear,
  getInvoiceConfiguration,
  normalizeCheckoutRequest,
  verifyRazorpaySignature,
} from '../src/utils/checkout.js';

const sellerEnvironment = {
  SELLER_NAME: 'PartyVello',
  SELLER_ADDRESS: 'Registered address',
  SELLER_STATE: 'Uttar Pradesh',
  SELLER_POSTAL_CODE: '201009',
  SELLER_GSTIN: '09ABCDE1234F1Z5',
  GST_PRODUCT_TAX_MAP_JSON: '{"SKU-1":{"hsnCode":"950300","unitOfMeasure":"NOS","gstRate":18}}',
  INVOICE_PREFIX: 'PV',
  GST_REVERSE_CHARGE_APPLICABLE: 'no',
};

const checkoutBody = (state = 'Uttar Pradesh') => ({
  items: [{ productId: 'product-1', quantity: 2, price: 0.01 }],
  customer: {
    fullName: 'Test Customer',
    email: 'customer@example.com',
    phone: '9876543210',
  },
  shippingAddress: {
    addressLine1: '1 Test Street',
    city: 'Ghaziabad',
    state,
    postalCode: '201009',
  },
});

const product = {
  id: 'product-1',
  sku: 'SKU-1',
  name: 'Test Product',
  wholesalePrice: 100,
  price: 200,
  stock: 5,
  available: true,
};

test('checkout quote derives prices and splits intra-state GST on the server', () => {
  const config = getInvoiceConfiguration(sellerEnvironment);
  const request = normalizeCheckoutRequest(checkoutBody());
  const quote = buildCheckoutQuote({
    products: [product],
    request,
    config,
    priceForProduct: (item) => item.wholesalePrice ?? item.price,
  });

  assert.equal(quote.subtotal, 200);
  assert.equal(quote.items[0].cgstAmount, 18);
  assert.equal(quote.items[0].sgstAmount, 18);
  assert.equal(quote.items[0].igstAmount, 0);
  assert.equal(quote.items[0].total, 236);
  assert.equal(quote.taxTotal, 36);
  assert.equal(quote.shippingAmount, 30);
  assert.equal(quote.shippingRatePercent, 15);
  assert.equal(quote.total, 266);
  assert.equal(quote.amountPaise, 26600);
});

test('checkout rounds shipping to paise and keeps it outside the product GST calculation', () => {
  const config = getInvoiceConfiguration(sellerEnvironment);
  const request = normalizeCheckoutRequest({
    ...checkoutBody(),
    items: [{ productId: 'product-1', quantity: 1 }],
  });
  const quote = buildCheckoutQuote({
    products: [{ ...product, wholesalePrice: 0.1 }],
    request,
    config,
    priceForProduct: (item) => item.wholesalePrice,
  });

  assert.equal(quote.subtotal, 0.1);
  assert.equal(quote.taxTotal, 0.02);
  assert.equal(quote.items[0].total, 0.12);
  assert.equal(quote.shippingAmount, 0.02);
  assert.equal(quote.total, 0.14);
});

test('checkout quote uses IGST when delivery is in another state', () => {
  const config = getInvoiceConfiguration(sellerEnvironment);
  const request = normalizeCheckoutRequest(checkoutBody('Delhi'));
  const quote = buildCheckoutQuote({
    products: [product],
    request,
    config,
    priceForProduct: (item) => item.wholesalePrice ?? item.price,
  });

  assert.equal(quote.items[0].cgstAmount, 0);
  assert.equal(quote.items[0].sgstAmount, 0);
  assert.equal(quote.items[0].igstAmount, 36);
  assert.equal(quote.shippingAmount, 30);
  assert.equal(quote.total, 266);
});

test('checkout refuses to quote products without confirmed HSN and GST configuration', () => {
  const config = getInvoiceConfiguration({
    ...sellerEnvironment,
    GST_PRODUCT_TAX_MAP_JSON: '{}',
  });

  assert.throws(
    () => buildCheckoutQuote({
      products: [product],
      request: normalizeCheckoutRequest(checkoutBody()),
      config,
      priceForProduct: (item) => item.wholesalePrice,
    }),
    /GST\/HSN details are not configured/,
  );
});

test('checkout blocks unconfirmed reverse-charge treatment', () => {
  assert.throws(
    () => getInvoiceConfiguration({
      ...sellerEnvironment,
      GST_REVERSE_CHARGE_APPLICABLE: '',
    }),
    /reverse-charge transactions are not supported/,
  );
});

test('checkout validates recipient address and GSTIN state', () => {
  assert.throws(
    () => normalizeCheckoutRequest({
      ...checkoutBody(),
      shippingAddress: { ...checkoutBody().shippingAddress, state: 'Not a state' },
    }),
    /Indian state/,
  );
  const request = normalizeCheckoutRequest({
    ...checkoutBody(),
    customer: { ...checkoutBody().customer, gstin: '07ABCDE1234F1Z5' },
  });
  assert.equal(request.customer.gstin, '07ABCDE1234F1Z5');
});

test('checkout combines duplicate product lines before validating quantities', () => {
  const body = checkoutBody();
  body.items = [
    { productId: 'product-1', quantity: 600 },
    { productId: 'product-1', quantity: 400 },
  ];
  assert.throws(() => normalizeCheckoutRequest(body), /combined quantity/);
});

test('checkout uses UTGST with CGST for same-territory supplies where applicable', () => {
  const config = getInvoiceConfiguration({
    ...sellerEnvironment,
    SELLER_STATE: 'Chandigarh',
    SELLER_POSTAL_CODE: '160017',
    SELLER_GSTIN: '04ABCDE1234F1Z5',
  });
  const request = normalizeCheckoutRequest(checkoutBody('Chandigarh'));
  const quote = buildCheckoutQuote({
    products: [product],
    request,
    config,
    priceForProduct: (item) => item.wholesalePrice ?? item.price,
  });

  assert.equal(quote.items[0].cgstAmount, 18);
  assert.equal(quote.items[0].sgstAmount, 0);
  assert.equal(quote.items[0].utgstAmount, 18);
  assert.equal(quote.shippingAmount, 30);
  assert.equal(quote.total, 266);
});

test('invoice numbers use the Indian financial year and configured prefix', () => {
  assert.equal(getFinancialYear(new Date('2026-03-31T12:00:00.000Z')), '2025-26');
  assert.equal(getFinancialYear(new Date('2026-04-01T00:00:00.000Z')), '2026-27');
  const invoiceNumber = formatInvoiceNumber('PV', '2026-27', 4);
  assert.equal(invoiceNumber, 'PV/26-27/000004');
  assert.ok(formatInvoiceNumber('ABC', '2026-27', 999999).length <= 16);
});

test('Razorpay payment signatures are verified and reject tampering', () => {
  const orderId = 'order_test_123';
  const paymentId = 'pay_test_456';
  const secret = 'test-secret';
  const signature = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  assert.equal(verifyRazorpaySignature(orderId, paymentId, signature, secret), true);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, signature, 'wrong-secret'), false);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, 'not-a-signature', secret), false);
});
