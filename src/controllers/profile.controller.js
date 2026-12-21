const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');

const updateProfile = asyncHandler(async (req, res) => {
  const { name, phone, bio, city, avatar, medicalProfile } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) throw new ApiError(404, 'User not found.', 'USER_NOT_FOUND');

  if (name && name.trim()) user.name = name.trim();
  if (phone !== undefined) user.phone = String(phone).trim();
  if (bio !== undefined) user.bio = String(bio).trim().slice(0, 600);
  if (city !== undefined) user.city = String(city).trim();
  if (avatar !== undefined) user.avatar = String(avatar).trim();

  if (medicalProfile && typeof medicalProfile === 'object') {
    user.medicalProfile = {
      bloodGroup: String(medicalProfile.bloodGroup || '').trim(),
      allergies: String(medicalProfile.allergies || '').trim(),
      chronicConditions: String(medicalProfile.chronicConditions || '').trim(),
      emergencyContact: String(medicalProfile.emergencyContact || '').trim(),
    };
  }

  await user.save();

  // Keep linked DoctorProfile name/avatar/city synced
  if (user.role === 'Operator') {
    await DoctorProfile.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          name: user.name,
          avatar: user.avatar,
          ...(user.city ? { city: user.city } : {}),
        },
      }
    );
  }

  res.json({
    success: true,
    message: 'Profile updated successfully.',
    user,
  });
});

// Optional Distinction Feature: Saved Specialists / Wishlist
const getWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id)
    .populate({
      path: 'wishlist',
      select: 'name department title degrees clinicName city consultationFee rating reviewCount avatar isVerified availableModes',
    })
    .lean();

  res.json({
    success: true,
    wishlist: user?.wishlist || [],
  });
});

const toggleWishlist = asyncHandler(async (req, res) => {
  const { doctorId } = req.params;
  const doctor = await DoctorProfile.findById(doctorId).select('_id name').lean();
  if (!doctor) {
    throw new ApiError(404, 'Specialist not found.', 'DOCTOR_NOT_FOUND');
  }

  const user = await User.findById(req.user._id);
  const exists = (user.wishlist || []).some((id) => String(id) === String(doctorId));

  if (exists) {
    user.wishlist = user.wishlist.filter((id) => String(id) !== String(doctorId));
  } else {
    user.wishlist = [...(user.wishlist || []), doctor._id];
  }
  await user.save();

  res.json({
    success: true,
    saved: !exists,
    message: exists
      ? `${doctor.name} removed from saved specialists.`
      : `${doctor.name} saved to your wishlist.`,
    wishlist: user.wishlist,
  });
});

module.exports = { updateProfile, getWishlist, toggleWishlist };
