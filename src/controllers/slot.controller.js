const Slot = require('../models/Slot');
const DoctorProfile = require('../models/DoctorProfile');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

// Public: list slots for a doctor (optional date/status filter)
const getDoctorSlotsPublic = asyncHandler(async (req, res) => {
  const { doctorId } = req.params;
  const { date, status = 'Available' } = req.query;

  const filter = { doctorId };
  if (status && status !== 'all') {
    filter.status = status;
  }
  if (date) {
    filter.date = date;
  } else {
    filter.date = { $gte: new Date().toISOString().slice(0, 10) };
  }

  const slots = await Slot.find(filter).sort({ date: 1, startTime: 1 }).lean();
  res.json({ success: true, slots });
});

// Protected (Operator/Admin): list own slots (or all if admin queries)
const getManagedSlots = asyncHandler(async (req, res) => {
  const { date, status, doctorId } = req.query;
  const filter = {};

  if (req.user.role === 'Admin' && doctorId) {
    filter.doctorId = doctorId;
  } else if (req.user.role === 'Operator') {
    filter.doctorUserId = req.user._id;
  }

  if (date) filter.date = date;
  if (status && status !== 'all') filter.status = status;

  const slots = await Slot.find(filter).sort({ date: 1, startTime: 1 }).lean();
  res.json({ success: true, slots });
});

// Protected (Operator): create slot — doctorId, clinicAffiliation, doctorName injected from session!
const createSlot = asyncHandler(async (req, res) => {
  const { date, startTime, endTime, fee, mode, notes = '' } = req.body;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ApiError(400, 'Please provide a valid date (YYYY-MM-DD).', 'INVALID_DATE');
  }
  if (!startTime || !endTime || !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
    throw new ApiError(400, 'Please provide valid start and end times (HH:mm).', 'INVALID_TIME');
  }

  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (endMin <= startMin) {
    throw new ApiError(400, 'End time must be later than start time.', 'INVALID_TIME_RANGE');
  }
  if (!['In-Person', 'Online'].includes(mode)) {
    throw new ApiError(400, 'Consultation mode must be either "In-Person" or "Online".', 'INVALID_MODE');
  }

  const doctorProfile = await DoctorProfile.findOne({ userId: req.user._id });
  if (!doctorProfile) {
    throw new ApiError(404, 'Specialist profile not found for your account.', 'DOCTOR_NOT_FOUND');
  }

  // Prevent overlapping slot creation at the same time space
  const existingSlots = await Slot.find({
    doctorId: doctorProfile._id,
    date,
    status: { $ne: 'Cancelled' },
  }).lean();

  const collision = existingSlots.find((s) => {
    const sStart = timeToMinutes(s.startTime);
    const sEnd = timeToMinutes(s.endTime);
    return startMin < sEnd && endMin > sStart;
  });

  if (collision) {
    throw new ApiError(
      409,
      `Time slot overlaps with an existing slot (${collision.startTime}–${collision.endTime}) on ${date}.`,
      'SLOT_OVERLAP'
    );
  }

  const parsedFee = fee !== undefined && fee !== '' ? Number(fee) : doctorProfile.consultationFee;
  if (Number.isNaN(parsedFee) || parsedFee < 0) {
    throw new ApiError(400, 'Consultation fee must be a valid non-negative number.', 'INVALID_FEE');
  }

  const slot = await Slot.create({
    doctorId: doctorProfile._id,
    doctorUserId: req.user._id,
    doctorName: doctorProfile.name,
    clinicAffiliation: doctorProfile.clinicName,
    department: doctorProfile.department,
    date,
    startTime,
    endTime,
    fee: parsedFee,
    mode,
    notes: String(notes).trim(),
    status: 'Available',
  });

  res.status(201).json({
    success: true,
    message: `Consultation slot created for ${date} (${startTime}–${endTime}).`,
    slot,
  });
});

// Protected (Operator/Admin): update slot
const updateSlot = asyncHandler(async (req, res) => {
  const slot = await Slot.findById(req.params.id);
  if (!slot) {
    throw new ApiError(404, 'Consultation slot not found.', 'SLOT_NOT_FOUND');
  }

  if (req.user.role !== 'Admin' && String(slot.doctorUserId) !== String(req.user._id)) {
    throw new ApiError(403, 'You can only manage your own consultation slots.', 'AUTH_FORBIDDEN');
  }

  if (slot.status === 'Booked') {
    throw new ApiError(409, 'Booked slots cannot be edited. Manage the active appointment instead.', 'SLOT_BOOKED');
  }

  const nextDate = req.body.date || slot.date;
  const nextStart = req.body.startTime || slot.startTime;
  const nextEnd = req.body.endTime || slot.endTime;

  const startMin = timeToMinutes(nextStart);
  const endMin = timeToMinutes(nextEnd);
  if (endMin <= startMin) {
    throw new ApiError(400, 'End time must be later than start time.', 'INVALID_TIME_RANGE');
  }

  const siblings = await Slot.find({
    _id: { $ne: slot._id },
    doctorId: slot.doctorId,
    date: nextDate,
    status: { $ne: 'Cancelled' },
  }).lean();

  const overlap = siblings.find((s) => startMin < timeToMinutes(s.endTime) && endMin > timeToMinutes(s.startTime));
  if (overlap) {
    throw new ApiError(
      409,
      `Updated time overlaps with existing slot (${overlap.startTime}–${overlap.endTime}) on ${nextDate}.`,
      'SLOT_OVERLAP'
    );
  }

  slot.date = nextDate;
  slot.startTime = nextStart;
  slot.endTime = nextEnd;
  if (req.body.fee !== undefined) slot.fee = Number(req.body.fee);
  if (req.body.mode && ['In-Person', 'Online'].includes(req.body.mode)) slot.mode = req.body.mode;
  if (req.body.notes !== undefined) slot.notes = String(req.body.notes).trim();
  if (req.body.status && ['Available', 'Cancelled'].includes(req.body.status)) {
    slot.status = req.body.status;
  }

  await slot.save();
  res.json({
    success: true,
    message: 'Consultation slot updated.',
    slot,
  });
});

// Protected (Operator/Admin): delete slot
const deleteSlot = asyncHandler(async (req, res) => {
  const slot = await Slot.findById(req.params.id);
  if (!slot) {
    throw new ApiError(404, 'Consultation slot not found.', 'SLOT_NOT_FOUND');
  }

  if (req.user.role !== 'Admin' && String(slot.doctorUserId) !== String(req.user._id)) {
    throw new ApiError(403, 'You can only remove your own consultation slots.', 'AUTH_FORBIDDEN');
  }

  if (slot.status === 'Booked') {
    throw new ApiError(409, 'Booked slots cannot be deleted while an appointment is active.', 'SLOT_BOOKED');
  }

  await slot.deleteOne();
  res.json({
    success: true,
    message: 'Consultation slot removed.',
  });
});

module.exports = {
  getDoctorSlotsPublic,
  getManagedSlots,
  createSlot,
  updateSlot,
  deleteSlot,
};
