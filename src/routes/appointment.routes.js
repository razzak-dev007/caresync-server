const express = require('express');
const {
  createAppointment,
  getMyAppointments,
  getOperatorQueue,
  getAppointmentById,
  cancelAppointment,
  updateAppointmentClinical,
  submitReview,
} = require('../controllers/appointment.controller');
const { authenticate, authorizeRoles } = require('../middlewares/auth.middleware');

const router = express.Router();

// Challenge 3: All appointment routes require valid JWT authentication
router.use(authenticate);

router.post('/', authorizeRoles('User', 'Admin'), createAppointment);
router.get('/my', getMyAppointments);
router.get('/queue', authorizeRoles('Operator', 'Admin'), getOperatorQueue);
router.get('/:id', getAppointmentById);
router.patch('/:id/cancel', cancelAppointment);
router.patch('/:id/clinical', authorizeRoles('Operator', 'Admin'), updateAppointmentClinical);
router.post('/:id/review', authorizeRoles('User'), submitReview);

module.exports = router;
