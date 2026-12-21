const express = require('express');
const {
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
} = require('../controllers/admin.controller');
const { authenticate, authorizeRoles } = require('../middlewares/auth.middleware');

const router = express.Router();

// Challenge 3: Strict Admin RBAC middleware for all /api/admin/* endpoints
router.use(authenticate, authorizeRoles('Admin'));

router.get('/analytics', getGlobalAnalytics);
router.get('/doctors', getAdminDoctors);
router.patch('/doctors/:id', updateDoctorVerification);
router.get('/users', getAdminUsers);
router.patch('/users/:id', updateAdminUser);
router.get('/transactions', getAdminTransactions);
router.get('/departments', getAdminDepartments);
router.post('/departments', createDepartment);
router.patch('/departments/:id', updateDepartment);
router.delete('/departments/:id', deleteDepartment);
router.get('/tickets', getSupportTickets);
router.patch('/tickets/:id', updateSupportTicketStatus);

module.exports = router;
