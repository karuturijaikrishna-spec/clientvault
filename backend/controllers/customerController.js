const Customer = require('../models/Customer');
const AuditLog = require('../models/AuditLog');

// Helper: Default to +91 ISD code when user omits a leading '+'
const normalizePhone = (phone = '') => {
  const trimmed = String(phone).trim();
  if (!trimmed) return '';
  return trimmed.startsWith('+') ? trimmed : `+91 ${trimmed}`;
};

// Helper: Mask phone & email for 'staff' and 'viewer'
const maskCustomerData = (customer, role) => {
  const obj = customer.toObject ? customer.toObject() : { ...customer };
  if (role === 'admin' || role === 'manager') return obj;

  if (obj.phone && obj.phone.length >= 6) {
    obj.phone = obj.phone.slice(0, -6) + '****' + obj.phone.slice(-2);
  }

  if (obj.email && obj.email.includes('@')) {
    const [local, domain] = obj.email.split('@');
    obj.email = `${local.slice(0, 2)}****@${domain}`;
  }

  return obj;
};

// @desc    Create a new customer
// @route   POST /api/customers
const createCustomer = async (req, res, next) => {
  try {
    const { fullName, email, phone, company, status } = req.body;

    const customer = await Customer.create({
      fullName,
      email,
      phone: normalizePhone(phone),
      company,
      status,
      createdBy: req.user._id,
    });

    await AuditLog.create({
      actor: req.user._id,
      action: 'CUSTOMER_CREATE',
      target: `${customer.fullName} (${customer.email})`,
    });

    res.status(201).json({
      success: true,
      message: 'Customer created successfully',
      data: customer,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all customers (with filter, search, sort & role-based masking)
// @route   GET /api/customers
const getCustomers = async (req, res, next) => {
  try {
    const { status, search, sort } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { company: { $regex: search, $options: 'i' } },
      ];
    }

    const sortOption = sort || '-createdAt';
    const customers = await Customer.find(query).sort(sortOption);

    const formattedData = customers.map((cust) =>
      maskCustomerData(cust, req.user.role)
    );

    res.status(200).json({
      success: true,
      count: formattedData.length,
      data: formattedData,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single customer by ID
// @route   GET /api/customers/:id
const getCustomerById = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      res.status(404);
      throw new Error('Customer not found');
    }

    res.status(200).json({
      success: true,
      data: maskCustomerData(customer, req.user.role),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update customer by ID
// @route   PUT /api/customers/:id
const updateCustomer = async (req, res, next) => {
  try {
    const updateData = { ...req.body };
    if (updateData.phone !== undefined) {
      updateData.phone = normalizePhone(updateData.phone);
    }

    const customer = await Customer.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    });

    if (!customer) {
      res.status(404);
      throw new Error('Customer not found');
    }

    await AuditLog.create({
      actor: req.user._id,
      action: 'CUSTOMER_UPDATE',
      target: `${customer.fullName} (${customer.email})`,
    });

    res.status(200).json({
      success: true,
      message: 'Customer updated successfully',
      data: customer,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete customer by ID (Admin only)
// @route   DELETE /api/customers/:id
const deleteCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findByIdAndDelete(req.params.id);
    if (!customer) {
      res.status(404);
      throw new Error('Customer not found');
    }

    await AuditLog.create({
      actor: req.user._id,
      action: 'CUSTOMER_DELETE',
      target: `${customer.fullName} (${customer.email})`,
    });

    res.status(200).json({
      success: true,
      message: 'Customer deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};