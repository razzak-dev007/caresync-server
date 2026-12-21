const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const asyncHandler = require('../utils/asyncHandler');

const getDepartments = asyncHandler(async (_req, res) => {
  const [departments, doctorCounts, totalConsultations] = await Promise.all([
    Department.find({ isActive: true }).sort({ name: 1 }).lean(),
    DoctorProfile.aggregate([
      {
        $match: {
          isVerified: true,
          isSuspended: { $ne: true },
          verificationStatus: 'Approved',
        },
      },
      {
        $group: {
          _id: '$department',
          specialistCount: { $sum: 1 },
          minFee: { $min: '$consultationFee' },
          avgRating: { $avg: '$rating' },
        },
      },
    ]),
    Appointment.countDocuments({ status: { $in: ['Confirmed', 'Completed', 'In-Progress'] } }),
  ]);

  const countMap = new Map(doctorCounts.map((d) => [d._id.toLowerCase(), d]));
  const enriched = departments.map((dept) => {
    const stats = countMap.get(dept.name.toLowerCase());
    return {
      ...dept,
      specialistCount: stats?.specialistCount || 0,
      minFee: stats?.minFee || 0,
      avgRating: stats?.avgRating ? Number(stats.avgRating.toFixed(1)) : 4.8,
    };
  });

  res.json({
    success: true,
    departments: enriched,
    meta: {
      totalDepartments: enriched.length,
      totalConsultations,
    },
  });
});

const getPublicTestimonials = asyncHandler(async (_req, res) => {
  const reviews = await Appointment.find({
    rating: { $gte: 4 },
    reviewComment: { $ne: '' },
  })
    .select('patientName doctorName department rating reviewComment reviewedAt')
    .sort({ reviewedAt: -1 })
    .limit(8)
    .lean();

  const [verifiedDoctors, completedCount, totalUsers] = await Promise.all([
    DoctorProfile.countDocuments({ isVerified: true, isSuspended: { $ne: true } }),
    Appointment.countDocuments({ status: 'Completed' }),
    Appointment.distinct('patientId'),
  ]);

  res.json({
    success: true,
    testimonials: reviews,
    metrics: {
      consultationsBase: 10000 + completedCount,
      verifiedDoctors,
      activePatients: totalUsers.length,
      satisfactionRate: 98.4,
    },
  });
});

module.exports = { getDepartments, getPublicTestimonials };
