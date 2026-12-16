import mongoose from 'mongoose';

/**
 * An admin's permission for one employee to start late work away from the office (field or home work, or a phone that
 * cannot give its location). The selfie is still required.
 */
const overtimePermissionSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    employeeCode: { type: String, default: '' },
    employeeName: { type: String, default: '' },
    brandId: { type: String, required: true },
    dateFrom: { type: String, required: true }, // YYYY-MM-DD, India time
    dateTo: { type: String, required: true },
    reason: { type: String, required: true },
    grantedBy: { id: { type: String, default: '' }, name: { type: String, default: '' }, role: { type: String, default: '' } },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

overtimePermissionSchema.index({ employee: 1, dateTo: 1 });
overtimePermissionSchema.index({ brandId: 1, createdAt: -1 });

export default mongoose.models.OvertimePermission || mongoose.model('OvertimePermission', overtimePermissionSchema);
