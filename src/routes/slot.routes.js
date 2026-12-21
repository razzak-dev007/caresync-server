const express = require('express');
const {
  getDoctorSlotsPublic,
  getManagedSlots,
  createSlot,
  updateSlot,
  deleteSlot,
} = require('../controllers/slot.controller');
const { authenticate, authorizeRoles } = require('../middlewares/auth.middleware');

const router = express.Router();

// Public slot lookup for a specific specialist
router.get('/doctor/:doctorId', getDoctorSlotsPublic);

// Challenge 3: Protected RBAC slot routes
router.get('/', authenticate, authorizeRoles('Operator', 'Admin'), getManagedSlots);
router.post('/', authenticate, authorizeRoles('Operator'), createSlot);
router.patch('/:id', authenticate, authorizeRoles('Operator', 'Admin'), updateSlot);
router.delete('/:id', authenticate, authorizeRoles('Operator', 'Admin'), deleteSlot);

module.exports = router;
