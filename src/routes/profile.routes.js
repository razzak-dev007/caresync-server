const express = require('express');
const { updateProfile, getWishlist, toggleWishlist } = require('../controllers/profile.controller');
const { authenticate } = require('../middlewares/auth.middleware');

const router = express.Router();

router.use(authenticate);

router.patch('/', updateProfile);
router.get('/wishlist', getWishlist);
router.post('/wishlist/:doctorId', toggleWishlist);

module.exports = router;
