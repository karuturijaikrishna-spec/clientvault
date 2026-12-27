const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      enum: [
        'CUSTOMER_CREATE',
        'CUSTOMER_UPDATE',
        'CUSTOMER_DELETE',
        'PASSWORD_RESET',
        'USER_ROLE_CHANGE',
      ],
    },
    target: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AuditLog', auditLogSchema);
