import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import InvoiceCounter from '../models/InvoiceCounter.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { appData } from '../utils/store.js';
import {
  buildCheckoutQuote,
  formatInvoiceNumber,
  getFinancialYear,
  getInvoiceConfiguration,
  normalizeCheckoutRequest,
  verifyRazorpaySignature,
} from '../utils/checkout.js';

const isMongoReady = () => mongoose.connection.readyState === 1;
const demoInvoiceSequences = new Map();
const getRazorpayCredentials = () => {
  const mode = String(process.env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!['test', 'live'].includes(mode) || !keyId || !keySecret) {
    const error = new Error('Razorpay mode and server credentials are not configured.');
    error.statusCode = 503;
    throw error;
  }
  if (!keyId.startsWith(`rzp_${mode}_`)) {
    const error = new Error(`Razorpay ${mode} mode requires a matching ${mode} API key.`);
    error.statusCode = 503;
    throw error;
  }
  return { keyId, keySecret };
};

const toPlainOrder = (order) => {
  if (!order) return null;
  const plainOrder = order.toObject ? order.toObject() : { ...order };
  plainOrder.id = String(plainOrder._id || plainOrder.id);
  delete plainOrder._id;
  delete plainOrder.__v;
  return plainOrder;
};

const getProducts = async (items) => {
  if (!isMongoReady()) {
    return appData.products.filter((product) =>
      items.some((item) => String(product.id || product._id) === item.productId),
    );
  }

  const invalidId = items.find((item) => !mongoose.Types.ObjectId.isValid(item.productId));
  if (invalidId) {
    const error = new Error('One or more cart products are no longer available.');
    error.statusCode = 409;
    throw error;
  }
  return Product.find({ _id: { $in: items.map((item) => item.productId) } }).lean();
};

const getQuote = async (body) => {
  const request = normalizeCheckoutRequest(body);
  const config = getInvoiceConfiguration();
  const products = await getProducts(request.items);
  const quote = buildCheckoutQuote({
    products,
    request,
    config,
    priceForProduct: (product) => product.wholesalePrice ?? product.price,
  });
  return { request, quote, config };
};

const razorpayRequest = async (path, options = {}) => {
  const { keyId, keySecret } = getRazorpayCredentials();

  let response;
  try {
    response = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...options,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch (requestError) {
    const error = new Error(`Unable to reach the Razorpay API. ${requestError.message}`);
    error.statusCode = 502;
    throw error;
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error?.description || 'Razorpay could not process the payment request.');
    error.statusCode = 502;
    throw error;
  }
  return result;
};

const nextInvoiceNumber = async (prefix, financialYear) => {
  if (isMongoReady()) {
    const counter = await InvoiceCounter.findByIdAndUpdate(
      financialYear,
      { $inc: { sequence: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    if (counter.sequence > 999999) {
      const error = new Error('The invoice sequence is full for this financial year; configure the next invoice series.');
      error.statusCode = 503;
      throw error;
    }
    return formatInvoiceNumber(prefix, financialYear, counter.sequence);
  }

  const existingNumbers = appData.orders
    .map((order) => order.invoice?.invoiceNumber)
    .filter((number) => typeof number === 'string' && number.startsWith(`${prefix}/${financialYear}/`))
    .map((number) => Number(number.split('/').pop()))
    .filter(Number.isSafeInteger);
  const next = Math.max(0, ...existingNumbers, demoInvoiceSequences.get(financialYear) || 0) + 1;
  if (next > 999999) {
    const error = new Error('The invoice sequence is full for this financial year; configure the next invoice series.');
    error.statusCode = 503;
    throw error;
  }
  demoInvoiceSequences.set(financialYear, next);
  return formatInvoiceNumber(prefix, financialYear, next);
};

const findOrderForUser = async (orderId, userId) => {
  if (isMongoReady()) {
    if (!mongoose.Types.ObjectId.isValid(orderId)) return null;
    const order = await Order.findOne({ _id: orderId, userId: String(userId) });
    return toPlainOrder(order);
  }
  return appData.orders.find(
    (order) => String(order.id || order._id) === String(orderId) && String(order.userId) === String(userId),
  ) || null;
};

const makeInvoice = (order, paymentId, invoiceNumber, invoiceDate) => ({
  invoiceNumber,
  issueDate: invoiceDate.toISOString(),
  orderId: order.id,
  seller: order.seller,
  customer: order.customer,
  shippingAddress: order.shippingAddress,
  placeOfSupply: order.placeOfSupply,
  items: order.items,
  subtotal: order.subtotal,
  taxTotal: order.taxTotal,
  shippingAmount: order.shippingAmount,
  shippingRatePercent: order.shippingRatePercent,
  total: order.total,
  currency: 'INR',
  reverseChargeApplicable: order.reverseChargeApplicable,
  payment: {
    provider: 'Razorpay',
    orderId: order.razorpayOrderId,
    paymentId,
    status: 'Paid',
  },
});

export const quoteOrder = async (req, res, next) => {
  try {
    const { quote } = await getQuote(req.body);
    const publicQuote = { ...quote };
    delete publicQuote.amountPaise;
    res.json({ quote: publicQuote });
  } catch (error) {
    next(error);
  }
};

export const createPaymentOrder = async (req, res, next) => {
  try {
    const { quote, config } = await getQuote(req.body);
    const { keyId } = getRazorpayCredentials();

    const orderId = isMongoReady()
      ? new mongoose.Types.ObjectId().toString()
      : `ord-${randomUUID()}`;
    const razorpayOrder = await razorpayRequest('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: quote.amountPaise,
        currency: 'INR',
        receipt: orderId.slice(0, 40),
        notes: { internal_order_id: orderId },
      }),
    });

    if (
      typeof razorpayOrder.id !== 'string'
      || !razorpayOrder.id
      || razorpayOrder.amount !== quote.amountPaise
      || razorpayOrder.currency !== 'INR'
    ) {
      const error = new Error('Razorpay returned an order with an unexpected amount or currency.');
      error.statusCode = 502;
      throw error;
    }

    const orderData = {
      userId: String(req.user.id),
      items: quote.items,
      customer: quote.customer,
      shippingAddress: quote.shippingAddress,
      seller: quote.seller,
      placeOfSupply: quote.placeOfSupply,
      invoicePrefix: config.invoicePrefix,
      reverseChargeApplicable: config.reverseChargeApplicable,
      subtotal: quote.subtotal,
      taxTotal: quote.taxTotal,
      shippingAmount: quote.shippingAmount,
      shippingRatePercent: quote.shippingRatePercent,
      total: quote.total,
      currency: 'INR',
      status: 'Pending',
      razorpayOrderId: razorpayOrder.id,
      createdAt: new Date().toISOString(),
    };

    if (isMongoReady()) {
      await Order.create({ _id: orderId, ...orderData });
    } else {
      appData.orders.push({ id: orderId, ...orderData });
    }

    const publicQuote = { ...quote };
    delete publicQuote.amountPaise;
    res.status(201).json({
      keyId,
      orderId,
      razorpayOrderId: razorpayOrder.id,
      amount: quote.amountPaise,
      currency: 'INR',
      customer: quote.customer,
      quote: publicQuote,
    });
  } catch (error) {
    next(error);
  }
};

export const verifyPayment = async (req, res, next) => {
  try {
    const {
      orderId,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
    } = req.body || {};
    if (
      typeof orderId !== 'string'
      || typeof razorpayOrderId !== 'string'
      || typeof razorpayPaymentId !== 'string'
      || typeof razorpaySignature !== 'string'
      || !orderId
      || !razorpayOrderId
      || !razorpayPaymentId
      || !razorpaySignature
      || razorpayOrderId.length > 100
      || razorpayPaymentId.length > 100
    ) {
      return res.status(400).json({ message: 'Payment verification details are incomplete.' });
    }

    const order = await findOrderForUser(orderId, req.user.id);
    if (!order || order.razorpayOrderId !== razorpayOrderId) {
      return res.status(404).json({ message: 'The payment order was not found.' });
    }

    if (order.status === 'Paid' && order.invoice) {
      if (order.razorpayPaymentId !== razorpayPaymentId) {
        return res.status(409).json({ message: 'This order has already been paid with a different payment.' });
      }
      return res.json({ invoice: order.invoice });
    }

    const { keySecret } = getRazorpayCredentials();
    if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, keySecret)) {
      return res.status(400).json({ message: 'The payment signature could not be verified.' });
    }

    const payment = await razorpayRequest(`/payments/${encodeURIComponent(razorpayPaymentId)}`);
    if (
      payment.id !== razorpayPaymentId
      || payment.order_id !== razorpayOrderId
      || payment.amount !== Math.round(order.total * 100)
      || payment.currency !== 'INR'
      || payment.status !== 'captured'
    ) {
      return res.status(409).json({ message: 'Razorpay has not confirmed a captured payment for this order yet.' });
    }

    const invoiceDate = new Date();
    const financialYear = getFinancialYear(invoiceDate);
    const invoiceNumber = await nextInvoiceNumber(order.invoicePrefix || 'PV', financialYear);
    const invoice = makeInvoice(order, razorpayPaymentId, invoiceNumber, invoiceDate);

    if (isMongoReady()) {
      const updated = await Order.findOneAndUpdate(
        { _id: order.id, userId: String(req.user.id), status: 'Pending' },
        { $set: { status: 'Paid', razorpayPaymentId, invoice } },
        { new: true },
      );
      if (!updated) {
        const latest = await findOrderForUser(order.id, req.user.id);
        if (latest?.status === 'Paid' && latest.razorpayPaymentId === razorpayPaymentId && latest.invoice) {
          return res.json({ invoice: latest.invoice });
        }
        return res.status(409).json({ message: 'The order status changed while payment was being verified.' });
      }
    } else {
      const storedOrder = appData.orders.find((item) => item.id === order.id);
      if (!storedOrder || storedOrder.status !== 'Pending') {
        return res.status(409).json({ message: 'The order status changed while payment was being verified.' });
      }
      storedOrder.status = 'Paid';
      storedOrder.razorpayPaymentId = razorpayPaymentId;
      storedOrder.invoice = invoice;
    }

    return res.json({ invoice });
  } catch (error) {
    return next(error);
  }
};

export const getInvoice = async (req, res, next) => {
  try {
    let order = await findOrderForUser(req.params.orderId, req.user.id);
    if (!order && req.user.role === 'admin') {
      if (isMongoReady() && mongoose.Types.ObjectId.isValid(req.params.orderId)) {
        order = toPlainOrder(await Order.findById(req.params.orderId));
      } else if (!isMongoReady()) {
        order = appData.orders.find((item) => String(item.id || item._id) === String(req.params.orderId)) || null;
      }
    }
    if (!order || !order.invoice) {
      return res.status(404).json({ message: 'An invoice is not available for this order.' });
    }
    res.json({ invoice: order.invoice });
  } catch (error) {
    next(error);
  }
};

export const getOrders = async (req, res, next) => {
  try {
    const orders = isMongoReady()
      ? await Order.find(req.user.role === 'admin' ? {} : { userId: String(req.user.id) }).sort({ createdAt: -1 })
      : req.user.role === 'admin'
        ? appData.orders
        : appData.orders.filter((order) => String(order.userId) === String(req.user.id));
    res.json({ orders: orders.map(toPlainOrder) });
  } catch (error) {
    next(error);
  }
};
