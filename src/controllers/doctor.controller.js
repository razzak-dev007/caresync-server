const DoctorProfile = require('../models/DoctorProfile');
const Slot = require('../models/Slot');
const Appointment = require('../models/Appointment');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

// Challenge 4: Compound Query, Pagination & Filtering
const getDoctors = asyncHandler(async (req, res) => {
  const {
    search = '',
    department = '',
    location = '',
    city = '',
    minFee,
    maxFee,
    mode = '',
    verified,
    featured,
    sort = 'rating_desc',
    page = 1,
    limit = 9,
  } = req.query;

  const filter = { isSuspended: { $ne: true } };

  // Default to showing approved doctors publicly unless explicitly requesting all
  if (verified === 'true') {
    filter.isVerified = true;
    filter.verificationStatus = 'Approved';
  } else if (verified === 'false') {
    filter.isVerified = false;
  } else {
    filter.verificationStatus = { $ne: 'Rejected' };
  }

  if (featured === 'true') {
    filter.featured = true;
    filter.isVerified = true;
  }

  if (department && department.toLowerCase() !== 'all') {
    filter.department = new RegExp(`^${escapeRegex(department.trim())}$`, 'i');
  }

  const targetLocation = (location || city || '').trim();
  if (targetLocation && targetLocation.toLowerCase() !== 'all') {
    const locRegex = new RegExp(escapeRegex(targetLocation), 'i');
    filter.$and = filter.$and || [];
    filter.$and.push({ $or: [{ city: locRegex }, { address: locRegex }, { clinicName: locRegex }] });
  }

  if (mode && ['Online', 'In-Person'].includes(mode)) {
    filter.availableModes = mode;
  }

  if (minFee !== undefined && minFee !== '') {
    const minVal = Number(minFee);
    if (!Number.isNaN(minVal) && minVal >= 0) {
      filter.consultationFee = { ...(filter.consultationFee || {}), $gte: minVal };
    }
  }
  if (maxFee !== undefined && maxFee !== '') {
    const maxVal = Number(maxFee);
    if (!Number.isNaN(maxVal) && maxVal >= 0) {
      filter.consultationFee = { ...(filter.consultationFee || {}), $lte: maxVal };
    }
  }

  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [
        { name: sRegex },
        { department: sRegex },
        { title: sRegex },
        { clinicName: sRegex },
        { city: sRegex },
        { conditionsTreated: sRegex },
        { bio: sRegex },
      ],
    });
  }

  const sortMap = {
    fee_asc: { consultationFee: 1, rating: -1 },
    fee_desc: { consultationFee: -1, rating: -1 },
    rating_desc: { isVerified: -1, rating: -1, reviewCount: -1 },
    experience_desc: { experienceYears: -1, rating: -1 },
    newest: { createdAt: -1 },
  };
  const sortObj = sortMap[sort] || sortMap.rating_desc;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 9));
  const skip = (pageNum - 1) * limitNum;

  const [doctors, total] = await Promise.all([
    DoctorProfile.find(filter).sort(sortObj).skip(skip).limit(limitNum).lean(),
    DoctorProfile.countDocuments(filter),
  ]);

  // Attach next available slot count for each doctor
  const today = new Date().toISOString().slice(0, 10);
  const doctorIds = doctors.map((d) => d._id);
  const slotCounts = await Slot.aggregate([
    {
      $match: {
        doctorId: { $in: doctorIds },
        status: 'Available',
        date: { $gte: today },
      },
    },
    {
      $group: {
        _id: '$doctorId',
        availableSlotsCount: { $sum: 1 },
        nextSlotDate: { $min: '$date' },
      },
    },
  ]);

  const slotMap = new Map(slotCounts.map((s) => [String(s._id), s]));
  const enriched = doctors.map((d) => ({
    ...d,
    availableSlotsCount: slotMap.get(String(d._id))?.availableSlotsCount || 0,
    nextSlotDate: slotMap.get(String(d._id))?.nextSlotDate || null,
  }));

  const totalPages = Math.max(1, Math.ceil(total / limitNum));

  res.json({
    success: true,
    doctors: enriched,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
      hasNext: pageNum < totalPages,
      hasPrev: pageNum > 1,
    },
  });
});

const getFeaturedDoctors = asyncHandler(async (_req, res) => {
  const doctors = await DoctorProfile.find({
    isVerified: true,
    isSuspended: { $ne: true },
    verificationStatus: 'Approved',
  })
    .sort({ featured: -1, rating: -1, reviewCount: -1 })
    .limit(6)
    .lean();

  res.json({ success: true, doctors });
});

const getDoctorById = asyncHandler(async (req, res) => {
  const doctor = await DoctorProfile.findById(req.params.id).lean();
  if (!doctor) {
    throw new ApiError(404, 'Specialist profile not found.', 'DOCTOR_NOT_FOUND');
  }

  const today = new Date().toISOString().slice(0, 10);
  const [slots, reviews] = await Promise.all([
    Slot.find({
      doctorId: doctor._id,
      status: 'Available',
      date: { $gte: today },
    })
      .sort({ date: 1, startTime: 1 })
      .lean(),
    Appointment.find({
      doctorId: doctor._id,
      rating: { $ne: null },
    })
      .select('patientName rating reviewComment reviewedAt department')
      .sort({ reviewedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  res.json({
    success: true,
    doctor,
    slots,
    reviews,
  });
});

const getMyDoctorProfile = asyncHandler(async (req, res) => {
  const doctor = await DoctorProfile.findOne({ userId: req.user._id }).lean();
  if (!doctor) {
    throw new ApiError(404, 'Doctor profile not found for this account.', 'DOCTOR_NOT_FOUND');
  }
  res.json({ success: true, doctor });
});

const updateMyDoctorProfile = asyncHandler(async (req, res) => {
  const allowed = [
    'title',
    'department',
    'degrees',
    'registrationNumber',
    'experienceYears',
    'bio',
    'clinicName',
    'city',
    'address',
    'consultationFee',
    'languages',
    'availableModes',
    'conditionsTreated',
    'licenseDocumentUrl',
    'certificateUrl',
  ];

  const update = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      update[key] = req.body[key];
    }
  }
  if (req.user.name) update.name = req.user.name;
  if (req.user.avatar) update.avatar = req.user.avatar;

  const doctor = await DoctorProfile.findOneAndUpdate(
    { userId: req.user._id },
    { $set: update },
    { new: true, runValidators: true }
  );

  if (!doctor) {
    throw new ApiError(404, 'Doctor profile not found.', 'DOCTOR_NOT_FOUND');
  }

  res.json({
    success: true,
    message: 'Specialist profile updated successfully.',
    doctor,
  });
});

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  getDoctors,
  getFeaturedDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateMyDoctorProfile,
};
