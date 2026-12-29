const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Customer full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Customer email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [
        /^\+[1-9]\d{0,2}[\s-]?(?:\d[\s-]?){6,14}$/,
        'Phone number must include an ISD code (e.g., +91 9876543210)',
      ],
    },
    company: {
      type: String,
      trim: true,
      default: 'Individual',
    },
    status: {
      type: String,
      enum: ['lead', 'active', 'inactive'],
      default: 'active',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Customer', customerSchema);