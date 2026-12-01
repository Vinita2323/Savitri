import mongoose from 'mongoose';

/** One row per push sent to an employee: what the push service answered. Kept for 30 days, never stores device tokens. */
const employeePushLogSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    type: { type: String, default: '' },
    title: { type: String, default: '' },
    // ACCEPTED means the push service took it, not that the phone has shown it
    status: { type: String, enum: ['ACCEPTED', 'PARTIAL', 'FAILED', 'NO_DEVICE', 'NOT_CONFIGURED'], required: true },
    devices: { type: Number, default: 0 },
    accepted: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    removed: { type: Number, default: 0 }, // dead device registrations deleted
    attempts: { type: Number, default: 0 },
    errorCodes: { type: [String], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

employeePushLogSchema.index({ employee: 1, createdAt: -1 });
employeePushLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export default mongoose.models.EmployeePushLog || mongoose.model('EmployeePushLog', employeePushLogSchema);
