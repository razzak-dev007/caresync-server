const express = require('express');
const { triageChat } = require('../controllers/ai.controller');

const router = express.Router();

router.post('/triage', triageChat);

module.exports = router;
