const express = require('express');
const { getOperatorAnalytics } = require('../controllers/analytics.controller');
const { authenticate, authorizeRoles } = require('../middlewares/auth.middleware');

const router = express.Router();

// Challenge 1: Aggregation Pipeline Analytics
router.get('/operator', authenticate, authorizeRoles('Operator', 'Admin'), getOperatorAnalytics);

module.exports = router;
