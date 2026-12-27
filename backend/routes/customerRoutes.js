const express = require('express');
const router = express.Router();
const {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
} = require('../controllers/customerController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// All routes below require a valid JWT token
router.use(protect);

router.route('/')
  .post(authorizeRoles('admin', 'manager', 'staff'), createCustomer)
  .get(getCustomers);

router.route('/:id')
  .get(getCustomerById)
  .put(authorizeRoles('admin', 'manager'), updateCustomer)
  .delete(authorizeRoles('admin'), deleteCustomer);

module.exports = router;