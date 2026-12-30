import express from 'express';
import { requireBrandForWrite } from '../utils/restrictedAdmin.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  getEmployees,
  getEmployeeById,
  createEmployee,
  updateEmployee,
  toggleEmployeeStatus,
  deleteEmployee,
  getAttendanceRecords,
  checkIn,
  checkOut,
  requestOrApproveCorrection,
  getTasks,
  createTask,
  createTasksBulk,
  updateTaskStatus,
  updateTask,
  addTaskComment,
  getLeaveRequests,
  submitLeaveRequest,
  reviewLeaveRequest,
  getShifts,
  createShift,
  updateShift,
  deleteShift,
  getHolidays,
  createHoliday,
  deleteHoliday,
  getEmployeeDashboardSummary,
} from '../controllers/employeeController.js';
import { correctAttendance } from '../controllers/employeeAdminController.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';

const router = express.Router();

// Role protection for all employee management endpoints
router.use(protect('admin', 'super_admin', 'super-admin'));
router.use(resolveBrandScope);
// Controllers read brandId from query/body; pin both to the validated scope so a header-selected
// brand can't be bypassed (or a different brand written) by omitting/forging brandId.
router.use((req, res, next) => {
  if (req.scope && !req.scope.isAll) {
    Object.defineProperty(req, 'query', {
      value: { ...req.query, brandId: req.scope.brandId },
      writable: true,
      configurable: true,
    });
    if (req.body && typeof req.body === 'object') {
      req.requestedBrandId = req.body.brandId; // what the form asked for, so that a different choice can be refused
      req.body.brandId = req.scope.brandId;
    }
  }
  next();
});

// 1. Dashboard Metrics
router.get('/dashboard-summary', getEmployeeDashboardSummary);

// 2. Attendance Tracking
router.get('/attendance/records', getAttendanceRecords);
router.post('/attendance/check-in', checkIn);
router.post('/attendance/check-out', checkOut);
router.patch('/attendance/:id/correction', requestOrApproveCorrection);
router.post('/attendance/manual', correctAttendance);

// 3. Task Management
router.get('/tasks/all', getTasks);
router.post('/tasks', requireBrandForWrite, createTask);
router.post('/tasks/bulk', requireBrandForWrite, createTasksBulk);
router.patch('/tasks/:id/status', updateTaskStatus);
router.put('/tasks/:id', updateTask);
router.post('/tasks/:id/comments', addTaskComment);

// 4. Leave Management
router.get('/leaves/all', getLeaveRequests);
router.post('/leaves', submitLeaveRequest);
router.patch('/leaves/:id/review', reviewLeaveRequest);

// 5. Shifts & Holidays
router.get('/shifts', getShifts);
router.post('/shifts', requireBrandForWrite, createShift);
router.put('/shifts/:id', requireBrandForWrite, updateShift);
router.delete('/shifts/:id', requireBrandForWrite, deleteShift);
router.get('/holidays', getHolidays);
router.post('/holidays', requireBrandForWrite, createHoliday);
router.delete('/holidays/:id', requireBrandForWrite, deleteHoliday);

// 6. Employee CRUD
router.get('/', getEmployees);
router.get('/:id', getEmployeeById);
router.post('/', requireBrandForWrite, createEmployee);
router.put('/:id', requireBrandForWrite, updateEmployee);
router.patch('/:id/status', toggleEmployeeStatus);
router.delete('/:id', deleteEmployee);

export default router;
