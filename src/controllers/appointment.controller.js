const Appointment = require('../models/Appointment');
const Slot = require('../models/Slot');
const DoctorProfile = require('../models/DoctorProfile');
const User = require('../models/User');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function generateBookingRef() {
  const rand = Math.floor(10000 + Math.random() * 89999);
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return `CS-${stamp}${rand}`;
}

// Challenge 2: Slot Collision & Double-Booking Prevention
const createAppointment = asyncHandler(async (req, res) => {
  const { slotId, symptoms = '', medicalHistoryNotes = '', patientPhone = '' } = req.body;

  if (!slotId) {
    throw new ApiError(400, 'Please select a consultation time slot.', 'SLOT_REQUIRED');
  }

  const slot = await Slot.findById(slotId);
  if (!slot) {
    throw new ApiError(404, 'Selected consultation slot was not found.', 'SLOT_NOT_FOUND');
  }

  if (slot.status !== 'Available') {
    throw new ApiError(
      409,
      'This time slot is no longer available. Please pick another consultation slot.',
      'SLOT_UNAVAILABLE'
    );
  }

  const doctor = await DoctorProfile.findById(slot.doctorId);
  if (!doctor || doctor.isSuspended) {
    throw new ApiError(404, 'The selected specialist is currently unavailable.', 'DOCTOR_UNAVAILABLE');
  }

  // Prevent doctor from booking themselves
  if (String(doctor.userId) === String(req.user._id)) {
    throw new ApiError(400, 'You cannot book an appointment with your own specialist profile.', 'SELF_BOOKING');
  }

  // Explicit collision check: verify requested doctorId, date, and time slot are NOT already Confirmed / In-Progress / Completed
  const existingConfirmed = await Appointment.findOne({
    doctorId: slot.doctorId,
    date: slot.date,
    startTime: slot.startTime,
    status: { $in: ['Confirmed', 'In-Progress', 'Completed'] },
  }).lean();

  if (existingConfirmed) {
    throw new ApiError(
      409,
      `Double-booking prevented: Dr. ${doctor.name} is already confirmed for ${slot.date} at ${slot.startTime}. Please choose another slot.`,
      'SLOT_COLLISION'
    );
  }

  // Prevent same patient from creating duplicate pending bookings on the same slot
  const duplicatePending = await Appointment.findOne({
    patientId: req.user._id,
    slotId: slot._id,
    status: 'Pending',
  });
  if (duplicatePending) {
    return res.status(200).json({
      success: true,
      message: 'You already have a pending booking for this slot. Complete payment to confirm it.',
      appointment: duplicatePending,
    });
  }

  const bookingRef = generateBookingRef();
  const appointment = await Appointment.create({
    bookingRef,
    patientId: req.user._id,
    patientName: req.user.name,
    patientEmail: req.user.email,
    patientPhone: patientPhone || req.user.phone || '',
    doctorId: doctor._id,
    doctorUserId: doctor.userId,
    doctorName: doctor.name,
    doctorRegistrationNumber: doctor.registrationNumber,
    department: doctor.department,
    clinicName: doctor.clinicName,
    slotId: slot._id,
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    mode: slot.mode,
    fee: slot.fee,
    symptoms: String(symptoms).trim(),
    medicalHistoryNotes: String(medicalHistoryNotes).trim(),
    status: 'Pending',
    paymentStatus: 'Unpaid',
    meetingLink: slot.mode === 'Online' ? `https://meet.jit.si/CareSync-${bookingRef}` : '',
  });

  res.status(201).json({
    success: true,
    message: 'Appointment reserved! Proceed to payment to confirm your consultation slot.',
    appointment,
  });
});

// Patient: view own appointments
const getMyAppointments = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = { patientId: req.user._id };
  if (status && status !== 'all') {
    filter.status = status;
  }

  const appointments = await Appointment.find(filter)
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, appointments });
});

// Operator: view patient queue for scheduled consultations
const getOperatorQueue = asyncHandler(async (req, res) => {
  const { status, date } = req.query;
  const filter = req.user.role === 'Admin' ? {} : { doctorUserId: req.user._id };
  if (status && status !== 'all') filter.status = status;
  if (date) filter.date = date;

  const appointments = await Appointment.find(filter)
    .populate('patientId', 'name email phone avatar city medicalProfile')
    .sort({ date: -1, startTime: 1 })
    .lean();

  res.json({ success: true, appointments });
});

// Single appointment (with ownership/role check)
const getAppointmentById = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id)
    .populate('patientId', 'name email phone avatar city medicalProfile')
    .populate('doctorId', 'name department title degrees registrationNumber clinicName city address avatar')
    .lean();

  if (!appointment) {
    throw new ApiError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  const isOwner = String(appointment.patientId?._id || appointment.patientId) === String(req.user._id);
  const isDoctor = String(appointment.doctorUserId) === String(req.user._id);
  if (!isOwner && !isDoctor && req.user.role !== 'Admin') {
    throw new ApiError(403, 'You are not authorized to view this appointment.', 'AUTH_FORBIDDEN');
  }

  res.json({ success: true, appointment });
});

// Patient: cancel pending appointment (real-time backend update)
const cancelAppointment = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    throw new ApiError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  const isOwner = String(appointment.patientId) === String(req.user._id);
  const isDoctor = String(appointment.doctorUserId) === String(req.user._id);
  if (!isOwner && !isDoctor && req.user.role !== 'Admin') {
    throw new ApiError(403, 'You are not authorized to cancel this appointment.', 'AUTH_FORBIDDEN');
  }

  if (req.user.role === 'User' && appointment.status !== 'Pending') {
    throw new ApiError(
      400,
      'Only pending appointments can be cancelled online. Please contact CareSync support for confirmed consultations.',
      'CANNOT_CANCEL'
    );
  }

  if (appointment.status === 'Completed' || appointment.status === 'Cancelled') {
    throw new ApiError(400, `Cannot cancel an appointment that is already ${appointment.status}.`, 'INVALID_STATUS');
  }

  appointment.status = 'Cancelled';
  appointment.cancelledReason = req.body.reason || 'Cancelled by user';
  await appointment.save();

  // Release the slot back to Available if it was booked by this appointment
  await Slot.findByIdAndUpdate(appointment.slotId, { $set: { status: 'Available' } });

  res.json({
    success: true,
    message: 'Appointment cancelled and time slot released.',
    appointment,
  });
});

// Operator/Admin: progress status (Pending -> Confirmed -> In-Progress -> Completed), attendance, prescription & notes
const updateAppointmentClinical = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    throw new ApiError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  if (req.user.role !== 'Admin' && String(appointment.doctorUserId) !== String(req.user._id)) {
    throw new ApiError(403, 'Only the assigned specialist can update consultation records.', 'AUTH_FORBIDDEN');
  }

  const { status, attendance, consultationNotes, prescription } = req.body;

  if (status) {
    const allowedStatuses = ['Pending', 'Confirmed', 'In-Progress', 'Completed', 'Cancelled'];
    if (!allowedStatuses.includes(status)) {
      throw new ApiError(400, 'Invalid appointment status.', 'INVALID_STATUS');
    }

    // Collision guard when manually confirming
    if (status === 'Confirmed' && appointment.status !== 'Confirmed') {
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
          'Cannot confirm: another confirmed appointment already occupies this time slot.',
          'SLOT_COLLISION'
        );
      }
      await Slot.findByIdAndUpdate(appointment.slotId, { $set: { status: 'Booked' } });
    }

    if (status === 'Cancelled') {
      await Slot.findByIdAndUpdate(appointment.slotId, { $set: { status: 'Available' } });
    }

    appointment.status = status;
  }

  if (attendance && ['Unmarked', 'Present', 'Absent'].includes(attendance)) {
    appointment.attendance = attendance;
  }

  if (consultationNotes !== undefined) {
    appointment.consultationNotes = String(consultationNotes).trim();
  }

  if (prescription && typeof prescription === 'object') {
    const meds = Array.isArray(prescription.medications)
      ? prescription.medications
          .filter((m) => m && String(m.name || '').trim())
          .map((m) => ({
            name: String(m.name).trim(),
            dosage: String(m.dosage || '').trim(),
            frequency: String(m.frequency || '').trim(),
            duration: String(m.duration || '').trim(),
          }))
      : [];

    appointment.prescription = {
      diagnosis: String(prescription.diagnosis || '').trim(),
      medications: meds,
      advice: String(prescription.advice || '').trim(),
      followUpDate: String(prescription.followUpDate || '').trim(),
      issuedAt: new Date(),
    };
  }

  await appointment.save();

  res.json({
    success: true,
    message: 'Consultation details saved successfully.',
    appointment,
  });
});

// Patient: submit rating/review after Completed consultation
const submitReview = asyncHandler(async (req, res) => {
  const { rating, reviewComment = '' } = req.body;
  const numRating = Number(rating);
  if (Number.isNaN(numRating) || numRating < 1 || numRating > 5) {
    throw new ApiError(400, 'Please provide a star rating between 1 and 5.', 'INVALID_RATING');
  }

  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) {
    throw new ApiError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
  }

  if (String(appointment.patientId) !== String(req.user._id)) {
    throw new ApiError(403, 'You can only review your own completed consultations.', 'AUTH_FORBIDDEN');
  }

  if (appointment.status !== 'Completed') {
    throw new ApiError(400, 'Reviews can only be submitted after a consultation is completed.', 'NOT_COMPLETED');
  }

  appointment.rating = numRating;
  appointment.reviewComment = String(reviewComment).trim();
  appointment.reviewedAt = new Date();
  await appointment.save();

  // Recalculate doctor's average rating via aggregation
  const stats = await Appointment.aggregate([
    { $match: { doctorId: appointment.doctorId, rating: { $ne: null } } },
    { $group: { _id: '$doctorId', avgRating: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);

  if (stats[0]) {
    await DoctorProfile.findByIdAndUpdate(appointment.doctorId, {
      $set: {
        rating: Number(stats[0].avgRating.toFixed(1)),
        reviewCount: stats[0].count,
      },
    });
  }

  res.json({
    success: true,
    message: 'Thank you for rating your consultation!',
    appointment,
  });
});

module.exports = {
  createAppointment,
  getMyAppointments,
  getOperatorQueue,
  getAppointmentById,
  cancelAppointment,
  updateAppointmentClinical,
  submitReview,
};
