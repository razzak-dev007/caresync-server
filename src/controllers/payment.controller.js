const crypto = require('crypto');
const env = require('../config/env');
const Appointment = require('../models/Appointment');
const Payment = require('../models/Payment');
const Slot = require('../models/Slot');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function isSSLCommerzConfigured() {
  return Boolean(
    env.sslStoreId &&
      env.sslStorePassword &&
      !env.sslStoreId.startsWith('your_') &&
      !env.sslStorePassword.startsWith('your_')
  );
}

function getSSLBaseUrl() {
  return env.sslIsLive ? 'https://securepay.sslcommerz.com' : 'https://sandbox.sslcommerz.com';
}

// Initiate SSLCommerz Sandbox payment (with clean local sandbox fallback when credentials are not set)
const initiatePayment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.body;
  if (!appointmentId) {
    throw new ApiError(400, 'appointmentId is required to initiate payment.', 'APPOINTMENT_REQUIRED');
  }

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    throw new ApiError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  if (String(appointment.patientId) !== String(req.user._id) && req.user.role !== 'Admin') {
    throw new ApiError(403, 'You can only pay for your own appointments.', 'AUTH_FORBIDDEN');
  }

  if (appointment.paymentStatus === 'Paid') {
    throw new ApiError(409, 'This appointment has already been paid.', 'ALREADY_PAID');
  }

  if (appointment.status === 'Cancelled') {
    throw new ApiError(400, 'Cannot pay for a cancelled appointment.', 'APPOINTMENT_CANCELLED');
  }

  // Re-verify slot collision before initiating payment
  const collision = await Appointment.findOne({
    _id: { $ne: appointment._id },
    doctorId: appointment.doctorId,
    date: appointment.date,
    startTime: appointment.startTime,
    status: { $in: ['Confirmed', 'In-Progress', 'Completed'] },
  }).lean();

  if (collision) {
    throw new ApiError(
      409,
      'This time slot was just confirmed by another patient. Please pick another available slot.',
      'SLOT_COLLISION'
    );
  }

  const transactionId = `CS-TXN-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  const useRealSSL = isSSLCommerzConfigured();

  const payment = await Payment.create({
    transactionId,
    bookingRef: appointment.bookingRef,
    appointmentId: appointment._id,
    patientId: appointment.patientId,
    patientName: appointment.patientName,
    patientEmail: appointment.patientEmail,
    doctorId: appointment.doctorId,
    doctorUserId: appointment.doctorUserId,
    doctorName: appointment.doctorName,
    department: appointment.department,
    amount: appointment.fee,
    currency: 'BDT',
    gateway: useRealSSL ? 'SSLCommerz' : 'SSLCommerz-Sandbox',
    status: 'Pending',
  });

  if (useRealSSL) {
    const formData = new URLSearchParams({
      store_id: env.sslStoreId,
      store_passwd: env.sslStorePassword,
      total_amount: String(appointment.fee),
      currency: 'BDT',
      tran_id: transactionId,
      success_url: `${env.serverUrl}/api/payments/success?tran_id=${encodeURIComponent(transactionId)}`,
      fail_url: `${env.serverUrl}/api/payments/fail?tran_id=${encodeURIComponent(transactionId)}`,
      cancel_url: `${env.serverUrl}/api/payments/cancel?tran_id=${encodeURIComponent(transactionId)}`,
      ipn_url: `${env.serverUrl}/api/payments/ipn`,
      shipping_method: 'NO',
      product_name: `Consultation - ${appointment.doctorName}`,
      product_category: 'Healthcare Consultation',
      product_profile: 'non-physical-goods',
      cus_name: appointment.patientName,
      cus_email: appointment.patientEmail,
      cus_add1: 'Dhaka',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: appointment.patientPhone || '01700000000',
    });

    const response = await fetch(`${getSSLBaseUrl()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });

    const sslData = await response.json();
    if (sslData && sslData.status === 'SUCCESS' && sslData.GatewayPageURL) {
      return res.json({
        success: true,
        mode: 'sslcommerz',
        transactionId,
        gatewayUrl: sslData.GatewayPageURL,
        payment,
      });
    }

    payment.status = 'Failed';
    payment.meta = sslData || {};
    await payment.save();
    throw new ApiError(502, 'SSLCommerz sandbox gateway could not initialize the session.', 'PAYMENT_INIT_FAILED');
  }

  // Built-in sandbox checkout simulator when SSLCommerz env keys aren't set
  const sandboxUrl = `${env.clientUrl}/payment/sandbox?tran_id=${encodeURIComponent(
    transactionId
  )}&amount=${appointment.fee}&booking=${encodeURIComponent(appointment.bookingRef)}&doctor=${encodeURIComponent(
    appointment.doctorName
  )}`;

  res.json({
    success: true,
    mode: 'sandbox-simulator',
    transactionId,
    gatewayUrl: sandboxUrl,
    payment,
    note: 'SSLCommerz sandbox credentials are not set in .env; using CareSync Sandbox Payment Simulator.',
  });
});

// Shared helper to finalize successful payment atomically
async function finalizeSuccess(tranId, valId, cardType, extraMeta = {}) {
  const payment = await Payment.findOne({ transactionId: tranId });
  if (!payment) {
    throw new ApiError(404, 'Payment transaction record not found.', 'PAYMENT_NOT_FOUND');
  }

  if (payment.status === 'Paid') {
    return payment;
  }

  const appointment = await Appointment.findById(payment.appointmentId);
  if (!appointment) {
    throw new ApiError(404, 'Linked appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  // Guard against race-condition double booking right before confirming
  const collision = await Appointment.findOne({
    _id: { $ne: appointment._id },
    doctorId: appointment.doctorId,
    date: appointment.date,
    startTime: appointment.startTime,
    status: { $in: ['Confirmed', 'In-Progress', 'Completed'] },
  }).lean();

  if (collision) {
    payment.status = 'Failed';
    payment.meta = { ...extraMeta, error: 'SLOT_COLLISION_AT_PAYMENT' };
    await payment.save();
    return payment;
  }

  const now = new Date();
  payment.status = 'Paid';
  payment.valId = valId || `VAL-${Date.now()}`;
  payment.cardType = cardType || 'SSL-SANDBOX';
  payment.paidAt = now;
  payment.meta = extraMeta;
  await payment.save();

  appointment.paymentStatus = 'Paid';
  appointment.status = 'Confirmed';
  appointment.transactionId = payment.transactionId;
  appointment.paidAt = now;
  await appointment.save();

  await Slot.findByIdAndUpdate(appointment.slotId, { $set: { status: 'Booked' } });

  return payment;
}

// SSLCommerz Success callback (supports POST form callback & GET simulator/redirect)
const paymentSuccess = asyncHandler(async (req, res) => {
  const tranId = req.body?.tran_id || req.query?.tran_id;
  const valId = req.body?.val_id || req.query?.val_id || `VAL-${Date.now().toString(36).toUpperCase()}`;
  const cardType = req.body?.card_type || req.query?.card_type || 'SSL-SANDBOX';

  if (!tranId) {
    return res.redirect(`${env.clientUrl}/payment/fail?reason=missing_tran_id`);
  }

  const payment = await finalizeSuccess(tranId, valId, cardType, req.body || {});
  if (payment.status !== 'Paid') {
    return res.redirect(
      `${env.clientUrl}/payment/fail?tran_id=${encodeURIComponent(tranId)}&reason=slot_collision`
    );
  }

  const acceptJson = req.headers.accept && req.headers.accept.includes('application/json') && req.body?.json;
  if (acceptJson) {
    return res.json({ success: true, message: 'Payment confirmed.', payment });
  }

  return res.redirect(
    `${env.clientUrl}/payment/success?tran_id=${encodeURIComponent(tranId)}&booking=${encodeURIComponent(
      payment.bookingRef
    )}&amount=${payment.amount}`
  );
});

const paymentFail = asyncHandler(async (req, res) => {
  const tranId = req.body?.tran_id || req.query?.tran_id;
  if (tranId) {
    const payment = await Payment.findOne({ transactionId: tranId });
    if (payment && payment.status === 'Pending') {
      payment.status = 'Failed';
      payment.meta = req.body || {};
      await payment.save();
      await Appointment.findByIdAndUpdate(payment.appointmentId, {
        $set: { paymentStatus: 'Failed' },
      });
    }
  }
  return res.redirect(
    `${env.clientUrl}/payment/fail?tran_id=${encodeURIComponent(tranId || '')}`
  );
});

const paymentCancel = asyncHandler(async (req, res) => {
  const tranId = req.body?.tran_id || req.query?.tran_id;
  if (tranId) {
    const payment = await Payment.findOne({ transactionId: tranId });
    if (payment && payment.status === 'Pending') {
      payment.status = 'Cancelled';
      await payment.save();
    }
  }
  return res.redirect(
    `${env.clientUrl}/payment/cancel?tran_id=${encodeURIComponent(tranId || '')}`
  );
});

const paymentIpn = asyncHandler(async (req, res) => {
  const { tran_id, status, val_id, card_type } = req.body || {};
  if (tran_id && status === 'VALID') {
    await finalizeSuccess(tran_id, val_id, card_type, req.body);
  }
  res.json({ received: true });
});

// Patient: own payment history
const getMyPayments = asyncHandler(async (req, res) => {
  const payments = await Payment.find({ patientId: req.user._id })
    .populate('appointmentId', 'date startTime endTime mode status doctorRegistrationNumber clinicName')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, payments });
});

// Public-ish lookup by transaction ID for success receipt screen (authenticated owner/admin)
const getPaymentByTransaction = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ transactionId: req.params.tranId })
    .populate('appointmentId', 'date startTime endTime mode status doctorRegistrationNumber clinicName department meetingLink')
    .lean();

  if (!payment) {
    throw new ApiError(404, 'Transaction record not found.', 'PAYMENT_NOT_FOUND');
  }

  if (
    String(payment.patientId) !== String(req.user._id) &&
    String(payment.doctorUserId) !== String(req.user._id) &&
    req.user.role !== 'Admin'
  ) {
    throw new ApiError(403, 'Not authorized to view this receipt.', 'AUTH_FORBIDDEN');
  }

  res.json({ success: true, payment });
});

module.exports = {
  initiatePayment,
  paymentSuccess,
  paymentFail,
  paymentCancel,
  paymentIpn,
  getMyPayments,
  getPaymentByTransaction,
};
