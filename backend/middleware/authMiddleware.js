const jwt = require('jsonwebtoken');
const User = require('../models/User');

// 1. Verify JWT Token (Authentication)
const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      req.user = await User.findById(decoded.id).select('-password');
      if (!req.user) {
        return res.status(401).json({ success: false, error: 'User no longer exists' });
      }

      return next();
    } catch (error) {
      return res.status(401).json({ success: false, error: 'Not authorized, invalid or expired token' });
    }
  }

  return res.status(401).json({ success: false, error: 'Not authorized, no token provided' });
};

// 2. Check User Role (Authorization)
const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Role '${req.user?.role}' is not authorized to perform this action`,
      });
    }
    next();
  };
};

module.exports = { protect, authorizeRoles };