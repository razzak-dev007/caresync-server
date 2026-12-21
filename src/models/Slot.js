const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema(
  {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      required: true,
      index: true,
    },
    doctorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    doctorName: {
      type: String,
      required: true,
      trim: true,
    },
    clinicAffiliation: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    startTime: {
      type: String, // HH:mm (24h)
      required: true,
      match: /^\d{2}:\d{2}$/,
    },
    endTime: {
      type: String, // HH:mm (24h)
      required: true,
      match: /^\d{2}:\d{2}$/,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
    },
    mode: {
      type: String,
      enum: ['In-Person', 'Online'],
      required: true,
    },
    status: {
      type: String,
      enum: ['Available', 'Booked', 'Cancelled'],
      default: 'Available',
      index: true,
    },
    notes: {
      type: String,
      default: '',
      maxlength: 300,
    },
  },
  { timestamps: true }
);

slotSchema.index({ doctorId: 1, date: 1, startTime: 1, endTime: 1 });

module.exports = mongoose.model('Slot', slotSchema);
