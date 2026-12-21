const express = require('express');
const { submitContactTicket } = require('../controllers/contact.controller');

const router = express.Router();

router.post('/', submitContactTicket);

module.exports = router;
