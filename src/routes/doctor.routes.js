const express = require('express');
const {
  getDoctors,
  getFeaturedDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateMyDoctorProfile,
} = require('../controllers/doctor.controller');
const { authenticate, authorizeRoles } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', getDoctors);
router.get('/featured', getFeaturedDoctors);
router.get('/me/profile', authenticate, authorizeRoles('Operator'), getMyDoctorProfile);
router.patch('/me/profile', authenticate, authorizeRoles('Operator'), updateMyDoctorProfile);
router.get('/:id', getDoctorById);

module.exports = router;
