const mongoose = require('mongoose');
const Appointment = require('../models/Appointment');
const Payment = require('../models/Payment');
const DoctorProfile = require('../models/DoctorProfile');
const asyncHandler = require('../utils/asyncHandler');

// Challenge 1: MongoDB Aggregation Pipeline (GET /api/analytics/operator)
// Uses $match, $group, and $project to compute total revenue, monthly appointment volume, and average patient ratings per doctor
const getOperatorAnalytics = asyncHandler(async (req, res) => {
  const matchStage =
    req.user.role === 'Admin' && req.query.doctorUserId
      ? { doctorUserId: new mongoose.Types.ObjectId(req.query.doctorUserId) }
      : req.user.role === 'Admin'
      ? {}
      : { doctorUserId: req.user._id };

  // 1. Summary aggregation ($match -> $group -> $project)
  const summaryPipeline = [
    { $match: matchStage },
    {
      $group: {
        _id: '$doctorId',
        doctorName: { $first: '$doctorName' },
        department: { $first: '$department' },
        totalAppointments: { $sum: 1 },
        completedConsultations: {
          $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
        },
        confirmedUpcoming: {
          $sum: { $cond: [{ $eq: ['$status', 'Confirmed'] }, 1, 0] },
        },
        pendingAppointments: {
          $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] },
        },
        cancelledAppointments: {
          $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] },
        },
        totalRevenue: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0] },
        },
        averageRating: { $avg: '$rating' },
        ratedCount: {
          $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        doctorId: '$_id',
        doctorName: 1,
        department: 1,
        totalAppointments: 1,
        completedConsultations: 1,
        confirmedUpcoming: 1,
        pendingAppointments: 1,
        cancelledAppointments: 1,
        totalRevenue: 1,
        averageRating: { $ifNull: [{ $round: ['$averageRating', 1] }, 0] },
        ratedCount: 1,
      },
    },
  ];

  // 2. Monthly appointment volume & revenue ($match -> $group -> $project -> $sort)
  const monthlyPipeline = [
    { $match: matchStage },
    {
      $group: {
        _id: {
          month: { $substr: ['$date', 0, 7] }, // YYYY-MM
        },
        appointments: { $sum: 1 },
        completed: {
          $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
        },
        revenue: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        month: '$_id.month',
        appointments: 1,
        completed: 1,
        revenue: 1,
      },
    },
    { $sort: { month: 1 } },
  ];

  // 3. Payment mode split
  const modePipeline = [
    { $match: matchStage },
    {
      $group: {
        _id: '$mode',
        count: { $sum: 1 },
        revenue: {
          $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$fee', 0] },
        },
      },
    },
    {
      $project: {
        _id: 0,
        mode: '$_id',
        count: 1,
        revenue: 1,
      },
    },
  ];

  const [perDoctor, monthlyVolume, modeBreakdown, doctorProfile, recentPayments] = await Promise.all([
    Appointment.aggregate(summaryPipeline),
    Appointment.aggregate(monthlyPipeline),
    Appointment.aggregate(modePipeline),
    req.user.role === 'Operator' ? DoctorProfile.findOne({ userId: req.user._id }).lean() : null,
    Payment.find(
      req.user.role === 'Admin' ? { status: 'Paid' } : { doctorUserId: req.user._id, status: 'Paid' }
    )
      .sort({ paidAt: -1 })
      .limit(8)
      .lean(),
  ]);

  const totals = perDoctor.reduce(
    (acc, row) => {
      acc.totalAppointments += row.totalAppointments;
      acc.completedConsultations += row.completedConsultations;
      acc.confirmedUpcoming += row.confirmedUpcoming;
      acc.pendingAppointments += row.pendingAppointments;
      acc.totalRevenue += row.totalRevenue;
      acc.ratingSum += row.averageRating * row.ratedCount;
      acc.ratedCount += row.ratedCount;
      return acc;
    },
    {
      totalAppointments: 0,
      completedConsultations: 0,
      confirmedUpcoming: 0,
      pendingAppointments: 0,
      totalRevenue: 0,
      ratingSum: 0,
      ratedCount: 0,
    }
  );

  const summary = {
    totalAppointments: totals.totalAppointments,
    completedConsultations: totals.completedConsultations,
    confirmedUpcoming: totals.confirmedUpcoming,
    pendingAppointments: totals.pendingAppointments,
    totalRevenue: totals.totalRevenue,
    averageRating: totals.ratedCount > 0 ? Number((totals.ratingSum / totals.ratedCount).toFixed(1)) : doctorProfile?.rating || 0,
    ratedCount: totals.ratedCount,
  };

  res.json({
    success: true,
    summary,
    perDoctor,
    monthlyVolume,
    modeBreakdown,
    recentPayments,
    doctorProfile,
  });
});

module.exports = { getOperatorAnalytics };
