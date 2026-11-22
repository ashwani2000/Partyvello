import { createHmac, timingSafeEqual } from 'node:crypto';
import { findIndiaState } from './indiaStates.js';

const gstinPattern = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/i;
export const SHIPPING_RATE_PERCENT = 15;

const createError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const toRupees = (paise) => paise / 100;
const roundPaise = (amount) => Math.round(amount);
const calculateShippingPaise = (subtotalPaise) =>
  Number((BigInt(subtotalPaise) * BigInt(SHIPPING_RATE_PERCENT) + 50n) / 100n);

export const normalizeCheckoutRequest = (body) => {
  const { items, customer, shippingAddress } = body || {};
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw createError('Add between 1 and 50 products to your cart.', 400);
  }

  const quantitiesByProduct = new Map();
  for (const item of items) {
    const productId = String(item?.productId || '').trim();
    const quantity = Number(item?.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999) {
      throw createError('Each product must have a valid ID and a quantity from 1 to 999.', 400);
    }
    const combinedQuantity = (quantitiesByProduct.get(productId) || 0) + quantity;
    if (combinedQuantity > 999) {
      throw createError('The combined quantity for a product cannot exceed 999.', 400);
    }
    quantitiesByProduct.set(productId, combinedQuantity);
  }
  const normalizedItems = [...quantitiesByProduct].map(([productId, quantity]) => ({ productId, quantity }));

  const fullName = String(customer?.fullName || '').trim();
  const email = String(customer?.email || '').trim().toLowerCase();
  const phone = String(customer?.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  const customerGstin = String(customer?.gstin || '').trim().toUpperCase();
  const addressLine1 = String(shippingAddress?.addressLine1 || '').trim();
  const addressLine2 = String(shippingAddress?.addressLine2 || '').trim();
  const city = String(shippingAddress?.city || '').trim();
  const state = findIndiaState(shippingAddress?.state);
  const postalCode = String(shippingAddress?.postalCode || '').trim();

  if (!fullName || fullName.length > 120) {
    throw createError('Enter your full name (up to 120 characters).', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw createError('Enter a valid email address.', 400);
  }
  if (!/^\d{10}$/.test(phone)) {
    throw createError('Enter a valid 10-digit Indian mobile number.', 400);
  }
  if (!addressLine1 || !city || !state || !/^[1-9]\d{5}$/.test(postalCode)) {
    throw createError('Enter your street address, city, Indian state, and 6-digit PIN code.', 400);
  }
  if (customerGstin && !gstinPattern.test(customerGstin)) {
    throw createError('Enter a valid 15-character GSTIN or leave the field blank.', 400);
  }
  return {
    items: normalizedItems,
    customer: { fullName, email, phone, gstin: customerGstin },
    shippingAddress: {
      addressLine1,
      addressLine2,
      city,
      state: state.name,
      stateCode: state.code,
      taxType: state.taxType || 'SGST',
      postalCode,
      country: 'India',
    },
  };
};

export const getInvoiceConfiguration = (env = process.env) => {
  const sellerName = String(env.SELLER_NAME || '').trim();
  const sellerAddress = String(env.SELLER_ADDRESS || '').trim();
  const sellerState = findIndiaState(env.SELLER_STATE);
  const sellerPostalCode = String(env.SELLER_POSTAL_CODE || '').trim();
  const sellerGstin = String(env.SELLER_GSTIN || '').trim().toUpperCase();
  const reverseChargeSetting = String(env.GST_REVERSE_CHARGE_APPLICABLE || '').trim().toLowerCase();

  if (!sellerName || !sellerAddress || !sellerState || !/^[1-9]\d{5}$/.test(sellerPostalCode)) {
    throw createError('Seller name, full registered address, state, and PIN code must be configured before checkout.', 503);
  }
  if (!gstinPattern.test(sellerGstin) || sellerGstin.slice(0, 2) !== sellerState.code) {
    throw createError('Configure a valid seller GSTIN that matches the registered state before checkout.', 503);
  }
  if (reverseChargeSetting !== 'no') {
    throw createError('Confirm GST_REVERSE_CHARGE_APPLICABLE=no before checkout; reverse-charge transactions are not supported.', 503);
  }

  let taxBySku;
  try {
    taxBySku = JSON.parse(String(env.GST_PRODUCT_TAX_MAP_JSON || '{}'));
  } catch {
    throw createError('GST_PRODUCT_TAX_MAP_JSON must contain valid JSON keyed by product SKU.', 503);
  }

  if (!taxBySku || Array.isArray(taxBySku) || typeof taxBySku !== 'object') {
    throw createError('GST_PRODUCT_TAX_MAP_JSON must be a JSON object keyed by product SKU.', 503);
  }

  for (const [sku, tax] of Object.entries(taxBySku)) {
    const rate = Number(tax?.gstRate);
    const unitOfMeasure = String(tax?.unitOfMeasure || '').trim().toUpperCase();
    if (
      !sku
      || !/^\d{4}(?:\d{2}){0,2}$/.test(String(tax?.hsnCode || ''))
      || !/^[A-Z]{2,5}$/.test(unitOfMeasure)
      || !Number.isFinite(rate)
      || rate < 0
      || rate > 100
    ) {
      throw createError(`Configure a valid HSN code, unit of measure, and GST rate for SKU ${sku || '(blank)'}.`, 503);
    }
    tax.unitOfMeasure = unitOfMeasure;
  }

  return {
    seller: {
      name: sellerName,
      address: sellerAddress,
      state: sellerState.name,
      stateCode: sellerState.code,
      postalCode: sellerPostalCode,
      gstin: sellerGstin,
    },
    invoicePrefix: String(env.INVOICE_PREFIX || 'PV').trim().replace(/[^\w/-]/g, '').slice(0, 3) || 'PV',
    reverseChargeApplicable: false,
    taxBySku,
  };
};

export const buildCheckoutQuote = ({ products, request, config, priceForProduct }) => {
  const isIntraState = request.shippingAddress.stateCode === config.seller.stateCode;
  const items = request.items.map(({ productId, quantity }) => {
    const product = products.find((candidate) => String(candidate.id || candidate._id) === productId);
    const stock = Number(product?.stock);
    if (!product || product.available === false || !Number.isFinite(stock) || stock < quantity) {
      throw createError(`Product ${product?.name || productId} is no longer available in the requested quantity.`, 409);
    }

    const price = Number(priceForProduct(product));
    if (!Number.isFinite(price) || price <= 0) {
      throw createError(`Product ${product.name} has an invalid price.`, 409);
    }

    const tax = config.taxBySku[product.sku];
    if (!tax) {
      throw createError(`GST/HSN details are not configured for product SKU ${product.sku}.`, 503);
    }

    const unitPricePaise = roundPaise(price * 100);
    const taxablePaise = unitPricePaise * quantity;
    const gstRate = Number(tax.gstRate);
    const cgstRate = isIntraState ? gstRate / 2 : 0;
    const sgstRate = isIntraState && request.shippingAddress.taxType !== 'UTGST' ? gstRate / 2 : 0;
    const utgstRate = isIntraState && request.shippingAddress.taxType === 'UTGST' ? gstRate / 2 : 0;
    const igstRate = isIntraState ? 0 : gstRate;
    const cgstPaise = roundPaise(taxablePaise * cgstRate / 100);
    const sgstPaise = roundPaise(taxablePaise * sgstRate / 100);
    const utgstPaise = roundPaise(taxablePaise * utgstRate / 100);
    const igstPaise = roundPaise(taxablePaise * igstRate / 100);
    const taxPaise = cgstPaise + sgstPaise + utgstPaise + igstPaise;
    if (!Number.isSafeInteger(unitPricePaise) || !Number.isSafeInteger(taxablePaise) || !Number.isSafeInteger(taxPaise)) {
      throw createError(`The total for product ${product.name} is too large to process.`, 409);
    }

    return {
      productId,
      sku: String(product.sku),
      name: String(product.name),
      hsnCode: String(tax.hsnCode),
      unitOfMeasure: tax.unitOfMeasure,
      quantity,
      unitPrice: toRupees(unitPricePaise),
      taxableValue: toRupees(taxablePaise),
      gstRate,
      cgstRate,
      cgstAmount: toRupees(cgstPaise),
      sgstRate,
      sgstAmount: toRupees(sgstPaise),
      utgstRate,
      utgstAmount: toRupees(utgstPaise),
      igstRate,
      igstAmount: toRupees(igstPaise),
      taxAmount: toRupees(taxPaise),
      total: toRupees(taxablePaise + taxPaise),
    };
  });

  const subtotalPaise = items.reduce((sum, item) => sum + roundPaise(item.taxableValue * 100), 0);
  const taxTotalPaise = items.reduce((sum, item) => sum + roundPaise(item.taxAmount * 100), 0);
  if (!Number.isSafeInteger(subtotalPaise) || !Number.isSafeInteger(taxTotalPaise)) {
    throw createError('The order total is too large to process.', 409);
  }
  const shippingPaise = calculateShippingPaise(subtotalPaise);
  const totalPaise = subtotalPaise + taxTotalPaise + shippingPaise;
  if (!Number.isSafeInteger(shippingPaise) || !Number.isSafeInteger(totalPaise)) {
    throw createError('The order total is too large to process.', 409);
  }

  return {
    customer: request.customer,
    shippingAddress: request.shippingAddress,
    seller: config.seller,
    placeOfSupply: {
      state: request.shippingAddress.state,
      stateCode: request.shippingAddress.stateCode,
    },
    items,
    subtotal: toRupees(subtotalPaise),
    taxTotal: toRupees(taxTotalPaise),
    shippingAmount: toRupees(shippingPaise),
    shippingRatePercent: SHIPPING_RATE_PERCENT,
    total: toRupees(totalPaise),
    amountPaise: totalPaise,
    currency: 'INR',
    reverseChargeApplicable: config.reverseChargeApplicable,
  };
};

export const verifyRazorpaySignature = (orderId, paymentId, signature, secret) => {
  if (!orderId || !paymentId || !/^[a-f\d]{64}$/i.test(String(signature || '')) || !secret) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
  const supplied = Buffer.from(signature, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};

export const getFinancialYear = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
};

export const formatInvoiceNumber = (prefix, financialYear, sequence) => {
  const shortFinancialYear = `${financialYear.slice(2, 4)}-${financialYear.slice(-2)}`;
  return `${prefix}/${shortFinancialYear}/${String(sequence).padStart(6, '0')}`;
};
