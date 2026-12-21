const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const Payment = require('../models/Payment');
const Department = require('../models/Department');
const SupportTicket = require('../models/SupportTicket');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

// Admin: Global Overview Analytics (MongoDB Aggregation)
const getGlobalAnalytics = asyncHandler(async (_req, res) => {
  const [
    totalUsers,
    totalDoctors,
    verifiedDoctors,
    pendingVerifications,
    totalAppointments,
    activeAppointments,
    revenueAgg,
    topSpecialties,
    monthlyTrend,
    openTickets,
  ] = await Promise.all([
    User.countDocuments({ role: 'User' }),
    DoctorProfile.countDocuments(),
    DoctorProfile.countDocuments({ isVerified: true, verificationStatus: 'Approved' }),
    DoctorProfile.countDocuments({ verificationStatus: 'Pending' }),
    Appointment.countDocuments(),
    Appointment.countDocuments({ status: { $in: ['Pending', 'Confirmed', 'In-Progress'] } }),
    Payment.aggregate([
      { $match: { status: 'Paid' } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amount' },
          paidTransactions: { $sum: 1 },
          avgTransaction: { $avg: '$amount' },
        },
      },
      {
        $project: {
          _id: 0,
          totalRevenue: 1,
          paidTransactions: 1,
          avgTransaction: { $round: ['$avgTransaction', 0] },
        },
      },
    ]),
    Appointment.aggregate([
      {
        $group: {
          _id: '$department',
          bookings: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0] } },
          avgRating: { $avg: '$rating' },
        },
      },
      {
        $project: {
          _id: 0,
          department: '$_id',
          bookings: 1,
          revenue: 1,
          avgRating: { $ifNull: [{ $round: ['$avgRating', 1] }, 0] },
        },
      },
      { $sort: { bookings: -1 } },
      { $limit: 6 },
    ]),
    Appointment.aggregate([
      {
        $group: {
          _id: { $substr: ['$date', 0, 7] },
          appointments: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0] } },
        },
      },
      {
        $project: { _id: 0, month: '$_id', appointments: 1, revenue: 1 },
      },
      { $sort: { month: 1 } },
    ]),
    SupportTicket.countDocuments({ status: 'Open' }),
  ]);

  res.json({
    success: true,
    overview: {
      totalRevenue: revenueAgg[0]?.totalRevenue || 0,
      paidTransactions: revenueAgg[0]?.paidTransactions || 0,
      avgTransaction: revenueAgg[0]?.avgTransaction || 0,
      totalUsers,
      totalDoctors,
      verifiedDoctors,
      pendingVerifications,
      totalAppointments,
      activeAppointments,
      openTickets,
    },
    topSpecialties,
    monthlyTrend,
  });
});

// Admin: list all doctors (including pending/rejected/suspended)
const getAdminDoctors = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = {};
  if (status && status !== 'all') {
    filter.verificationStatus = status;
  }

  const doctors = await DoctorProfile.find(filter)
    .populate('userId', 'name email role isSuspended createdAt')
    .sort({ verificationStatus: 1, createdAt: -1 })
    .lean();

  res.json({ success: true, doctors });
});

// Admin: approve/reject doctor, toggle verification badge, toggle featured, suspend/reactivate
const updateDoctorVerification = asyncHandler(async (req, res) => {
  const { verificationStatus, isVerified, featured, isSuspended, verificationNotes } = req.body;
  const doctor = await DoctorProfile.findById(req.params.id);
  if (!doctor) {
    throw new ApiError(404, 'Doctor profile not found.', 'DOCTOR_NOT_FOUND');
  }

  if (verificationStatus && ['Pending', 'Approved', 'Rejected'].includes(verificationStatus)) {
    doctor.verificationStatus = verificationStatus;
    if (verificationStatus === 'Approved') doctor.isVerified = true;
    if (verificationStatus === 'Rejected') doctor.isVerified = false;
  }

  if (typeof isVerified === 'boolean') {
    doctor.isVerified = isVerified;
    if (isVerified) doctor.verificationStatus = 'Approved';
  }

  if (typeof featured === 'boolean') {
    doctor.featured = featured;
  }

  if (typeof verificationNotes === 'string') {
    doctor.verificationNotes = verificationNotes.trim();
  }

  if (typeof isSuspended === 'boolean') {
    doctor.isSuspended = isSuspended;
    await User.findByIdAndUpdate(doctor.userId, { $set: { isSuspended } });
  }

  await doctor.save();

  res.json({
    success: true,
    message: `Updated ${doctor.name}'s specialist status.`,
    doctor,
  });
});

// Admin: list all users & roles
const getAdminUsers = asyncHandler(async (req, res) => {
  const { role, search } = req.query;
  const filter = {};
  if (role && role !== 'all') filter.role = role;
  if (search && search.trim()) {
    const r = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: r }, { email: r }];
  }

  const users = await User.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ success: true, users });
});

// Admin: update user role or suspend status
const updateAdminUser = asyncHandler(async (req, res) => {
  const { role, isSuspended } = req.body;
  const user = await User.findById(req.params.id);
  if (!user) {
    throw new ApiError(404, 'User not found.', 'USER_NOT_FOUND');
  }

  if (String(user._id) === String(req.user._id) && isSuspended === true) {
    throw new ApiError(400, 'You cannot suspend your own admin account.', 'CANNOT_SELF_SUSPEND');
  }

  if (role && ['Admin', 'Operator', 'User'].includes(role)) {
    user.role = role;
    // Ensure a DoctorProfile exists if promoted to Operator
    if (role === 'Operator') {
      const existingProfile = await DoctorProfile.findOne({ userId: user._id });
      if (!existingProfile) {
        await DoctorProfile.create({
          userId: user._id,
          name: user.name,
          email: user.email,
          avatar: user.avatar,
          department: 'General Medicine',
          registrationNumber: `BMDC-P-${Math.floor(10000 + Math.random() * 89999)}`,
          consultationFee: 900,
          verificationStatus: 'Pending',
          isVerified: false,
        });
      }
    }
  }

  if (typeof isSuspended === 'boolean') {
    user.isSuspended = isSuspended;
    await DoctorProfile.findOneAndUpdate({ userId: user._id }, { $set: { isSuspended } });
  }

  await user.save();

  res.json({
    success: true,
    message: `Updated ${user.name}'s account settings.`,
    user,
  });
});

// Admin: Transaction Audit
const getAdminTransactions = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = {};
  if (status && status !== 'all') filter.status = status;

  const transactions = await Payment.find(filter)
    .populate('appointmentId', 'date startTime endTime mode status')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, transactions });
});

// Admin: list & manage departments
const getAdminDepartments = asyncHandler(async (_req, res) => {
  const departments = await Department.find().sort({ name: 1 }).lean();
  const counts = await DoctorProfile.aggregate([
    { $group: { _id: '$department', totalDoctors: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [c._id.toLowerCase(), c.totalDoctors]));
  res.json({
    success: true,
    departments: departments.map((d) => ({
      ...d,
      specialistCount: countMap.get(d.name.toLowerCase()) || 0,
    })),
  });
});

const createDepartment = asyncHandler(async (req, res) => {
  const { name, description, icon = 'Stethoscope', commonConditions = [], avgWaitTime = '15 mins' } = req.body;
  if (!name || !description) {
    throw new ApiError(400, 'Department name and description are required.', 'VALIDATION_ERROR');
  }
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  const department = await Department.create({
    name: name.trim(),
    slug,
    description: description.trim(),
    icon,
    commonConditions: Array.isArray(commonConditions)
      ? commonConditions
      : String(commonConditions)
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
    avgWaitTime,
  });

  res.status(201).json({ success: true, message: 'Department created.', department });
});

const updateDepartment = asyncHandler(async (req, res) => {
  const { name, description, icon, avgWaitTime, isActive, commonConditions } = req.body;
  const dept = await Department.findById(req.params.id);
  if (!dept) {
    throw new ApiError(404, 'Department not found.', 'NOT_FOUND');
  }
  if (name && name.trim()) {
    dept.name = name.trim();
    dept.slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  }
  if (description !== undefined) dept.description = String(description).trim();
  if (icon) dept.icon = icon;
  if (avgWaitTime) dept.avgWaitTime = String(avgWaitTime).trim();
  if (typeof isActive === 'boolean') dept.isActive = isActive;
  if (commonConditions !== undefined) {
    dept.commonConditions = Array.isArray(commonConditions)
      ? commonConditions
      : String(commonConditions)
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
  }
  await dept.save();
  res.json({ success: true, message: `Updated ${dept.name} department.`, department: dept });
});

const deleteDepartment = asyncHandler(async (req, res) => {
  const dept = await Department.findByIdAndDelete(req.params.id);
  if (!dept) {
    throw new ApiError(404, 'Department not found.', 'NOT_FOUND');
  }
  res.json({ success: true, message: `Removed ${dept.name} department.` });
});

// Admin: support tickets
const getSupportTickets = asyncHandler(async (_req, res) => {
  const tickets = await SupportTicket.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, tickets });
});

const updateSupportTicketStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!['Open', 'In-Progress', 'Resolved'].includes(status)) {
    throw new ApiError(400, 'Invalid ticket status.', 'INVALID_STATUS');
  }
  const ticket = await SupportTicket.findByIdAndUpdate(
    req.params.id,
    { $set: { status } },
    { new: true }
  );
  if (!ticket) {
    throw new ApiError(404, 'Support ticket not found.', 'NOT_FOUND');
  }
  res.json({ success: true, message: 'Ticket status updated.', ticket });
});

module.exports = {
  getGlobalAnalytics,
  getAdminDoctors,
  updateDoctorVerification,
  getAdminUsers,
  updateAdminUser,
  getAdminTransactions,
  getAdminDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getSupportTickets,
  updateSupportTicketStatus,
};
