const mongoose = require('mongoose');

const doctorProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    avatar: {
      type: String,
      default: '',
    },
    title: {
      type: String,
      default: 'Consultant Specialist',
      trim: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    degrees: {
      type: String,
      default: 'MBBS, FCPS',
      trim: true,
    },
    registrationNumber: {
      type: String,
      required: true,
      trim: true,
    },
    experienceYears: {
      type: Number,
      default: 5,
      min: 0,
    },
    bio: {
      type: String,
      default: '',
      maxlength: 1200,
    },
    clinicName: {
      type: String,
      default: 'CareSync Medical Center',
      trim: true,
    },
    city: {
      type: String,
      default: 'Dhaka',
      trim: true,
      index: true,
    },
    address: {
      type: String,
      default: '',
      trim: true,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
      index: true,
    },
    languages: {
      type: [String],
      default: ['English', 'Bengali'],
    },
    availableModes: {
      type: [String],
      enum: ['Online', 'In-Person'],
      default: ['Online', 'In-Person'],
    },
    conditionsTreated: {
      type: [String],
      default: [],
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    reviewCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    verificationNotes: {
      type: String,
      default: '',
    },
    licenseDocumentUrl: {
      type: String,
      default: '',
    },
    certificateUrl: {
      type: String,
      default: '',
    },
    featured: {
      type: Boolean,
      default: false,
      index: true,
    },
    isSuspended: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

doctorProfileSchema.index({ department: 1, city: 1, consultationFee: 1 });
doctorProfileSchema.index({ name: 'text', department: 'text', city: 'text', clinicName: 'text', conditionsTreated: 'text' });

module.exports = mongoose.model('DoctorProfile', doctorProfileSchema);
