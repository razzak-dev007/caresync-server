const SupportTicket = require('../models/SupportTicket');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const submitContactTicket = asyncHandler(async (req, res) => {
  const { name, email, subject, message, priority = 'Normal' } = req.body;

  if (!name?.trim() || !email?.trim() || !subject?.trim() || !message?.trim()) {
    throw new ApiError(400, 'Please fill in your name, email, subject, and message.', 'VALIDATION_ERROR');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'Please provide a valid email address.', 'INVALID_EMAIL');
  }

  const ticketRef = `SUP-${Math.floor(1000 + Math.random() * 8999)}`;
  const validPriority = ['Low', 'Normal', 'High', 'Urgent'].includes(priority) ? priority : 'Normal';

  const ticket = await SupportTicket.create({
    ticketRef,
    name: name.trim(),
    email: email.toLowerCase().trim(),
    subject: subject.trim(),
    message: message.trim().slice(0, 2000),
    priority: validPriority,
  });

  res.status(201).json({
    success: true,
    message: `Support ticket ${ticketRef} submitted! Our care desk responds within 2 business hours.`,
    ticket,
  });
});

module.exports = { submitContactTicket };
