const express = require('express');
const { getDepartments, getPublicTestimonials } = require('../controllers/department.controller');

const router = express.Router();

router.get('/', getDepartments);
router.get('/testimonials', getPublicTestimonials);

module.exports = router;
