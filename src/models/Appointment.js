const mongoose = require('mongoose');

const medicationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    dosage: { type: String, default: '', trim: true },
    frequency: { type: String, default: '', trim: true },
    duration: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
    bookingRef: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patientName: {
      type: String,
      required: true,
      trim: true,
    },
    patientEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    patientPhone: {
      type: String,
      default: '',
    },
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
    },
    doctorRegistrationNumber: {
      type: String,
      default: '',
    },
    department: {
      type: String,
      required: true,
    },
    clinicName: {
      type: String,
      default: '',
    },
    slotId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Slot',
      required: true,
      index: true,
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    startTime: {
      type: String, // HH:mm
      required: true,
    },
    endTime: {
      type: String, // HH:mm
      required: true,
    },
    mode: {
      type: String,
      enum: ['In-Person', 'Online'],
      required: true,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
    },
    symptoms: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    medicalHistoryNotes: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'In-Progress', 'Completed', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    attendance: {
      type: String,
      enum: ['Unmarked', 'Present', 'Absent'],
      default: 'Unmarked',
    },
    paymentStatus: {
      type: String,
      enum: ['Unpaid', 'Paid', 'Failed', 'Refunded'],
      default: 'Unpaid',
      index: true,
    },
    transactionId: {
      type: String,
      default: '',
    },
    paidAt: {
      type: Date,
      default: null,
    },
    meetingLink: {
      type: String,
      default: '',
    },
    prescription: {
      diagnosis: { type: String, default: '' },
      medications: { type: [medicationSchema], default: [] },
      advice: { type: String, default: '' },
      followUpDate: { type: String, default: '' },
      issuedAt: { type: Date, default: null },
    },
    consultationNotes: {
      type: String,
      default: '',
      maxlength: 3000,
    },
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: null,
    },
    reviewComment: {
      type: String,
      default: '',
      maxlength: 600,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    cancelledReason: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

// Challenge 2: Prevent double-booking of Confirmed appointments for same doctor/date/startTime
appointmentSchema.index(
  { doctorId: 1, date: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'Confirmed' },
    name: 'unique_confirmed_doctor_slot',
  }
);

module.exports = mongoose.model('Appointment', appointmentSchema);
