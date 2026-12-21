const express = require('express');
const {
  initiatePayment,
  paymentSuccess,
  paymentFail,
  paymentCancel,
  paymentIpn,
  getMyPayments,
  getPaymentByTransaction,
} = require('../controllers/payment.controller');
const { authenticate } = require('../middlewares/auth.middleware');

const router = express.Router();

// Gateway callbacks (must accept unauthenticated browser/server POST & GET redirects)
router.post('/success', paymentSuccess);
router.get('/success', paymentSuccess);
router.post('/fail', paymentFail);
router.get('/fail', paymentFail);
router.post('/cancel', paymentCancel);
router.get('/cancel', paymentCancel);
router.post('/ipn', paymentIpn);

// Authenticated payment routes
router.post('/init', authenticate, initiatePayment);
router.get('/my', authenticate, getMyPayments);
router.get('/transaction/:tranId', authenticate, getPaymentByTransaction);

module.exports = router;
