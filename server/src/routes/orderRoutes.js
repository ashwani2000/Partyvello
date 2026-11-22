import express from 'express';
import {
  createPaymentOrder,
  getInvoice,
  getOrders,
  quoteOrder,
  verifyPayment,
} from '../controllers/orderController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', protect, getOrders);
router.post('/quote', protect, quoteOrder);
router.post('/payment/order', protect, createPaymentOrder);
router.post('/payment/verify', protect, verifyPayment);
router.get('/:orderId/invoice', protect, getInvoice);

export default router;
