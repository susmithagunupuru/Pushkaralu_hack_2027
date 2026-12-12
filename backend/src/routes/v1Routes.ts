import { Router } from 'express';
import {
  adminLoginHandler,
  createAdminStaffHandler,
  getAdminDashboardHandler,
  getAdminMeHandler,
  listAdminBookingsHandler,
  listAdminParkingHandler,
  listAdminStaffHandler,
  resetAdminStaffPasswordHandler,
  updateAdminLotStatusHandler,
  updateAdminStaffHandler,
} from '../controllers/adminController.js';
import {
  allocateBookingHandler,
  cancelBookingHandler,
  getBookingHandler,
  getBookingRouteHandler,
} from '../controllers/bookingController.js';
import {
  demoDriverLoginHandler,
  getDriverBookingHistoryHandler,
  getDriverHandler,
  getMyDriverProfileHandler,
  registerDriverHandler,
} from '../controllers/driverController.js';
import { healthHandler } from '../controllers/healthController.js';
import {
  getGhatZonesHandler,
  getParkingLotsHandler,
} from '../controllers/parkingController.js';
import {
  getBookingQrHandler,
  verifyQrHandler,
} from '../controllers/qrController.js';
import {
  getStaffMeHandler,
  staffLoginHandler,
} from '../controllers/staffController.js';
import { authenticateJwt, requireRoles } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  allocateBookingSchema,
  demoDriverLoginSchema,
  registerDriverSchema,
  verifyQrSchema,
} from '../validators/driverValidators.js';
import { staffLoginSchema } from '../validators/staffValidators.js';
import {
  adminLoginSchema,
  createStaffSchema,
  resetStaffPasswordSchema,
  updateLotStatusSchema,
  updateStaffSchema,
} from '../validators/adminValidators.js';

export const v1Router = Router();

v1Router.get('/health', healthHandler);

// Driver Demo-Mode Authentication (Hackathon demo only; requires DEMO_AUTH_ENABLED=true)
v1Router.post(
  '/drivers/auth/demo-login',
  validateBody(demoDriverLoginSchema),
  demoDriverLoginHandler
);

// Protected Driver & Vehicle endpoints (Authenticated DRIVER accessing own records only)
v1Router.post(
  '/drivers/register',
  authenticateJwt,
  requireRoles('DRIVER'),
  validateBody(registerDriverSchema),
  registerDriverHandler
);
v1Router.get(
  '/drivers/me',
  authenticateJwt,
  requireRoles('DRIVER'),
  getMyDriverProfileHandler
);
v1Router.get(
  '/drivers/bookings',
  authenticateJwt,
  requireRoles('DRIVER'),
  getDriverBookingHistoryHandler
);
v1Router.get(
  '/drivers/:id',
  authenticateJwt,
  requireRoles('DRIVER'),
  getDriverHandler
);

// Protected Booking & Allocation endpoints (Ownership enforced per req.auth.driverId)
v1Router.post(
  '/bookings/allocate',
  authenticateJwt,
  requireRoles('DRIVER'),
  validateBody(allocateBookingSchema),
  allocateBookingHandler
);
v1Router.get(
  '/bookings/:id',
  authenticateJwt,
  requireRoles('DRIVER'),
  getBookingHandler
);
v1Router.get(
  '/bookings/:id/route',
  authenticateJwt,
  requireRoles('DRIVER'),
  getBookingRouteHandler
);
v1Router.get(
  '/bookings/:id/qr',
  authenticateJwt,
  requireRoles('DRIVER'),
  getBookingQrHandler
);
v1Router.post(
  '/bookings/:id/cancel',
  authenticateJwt,
  requireRoles('DRIVER'),
  cancelBookingHandler
);

// Gate Operator / Staff Authentication & Profile endpoints
v1Router.post(
  '/staff/auth/login',
  validateBody(staffLoginSchema),
  staffLoginHandler
);
v1Router.get(
  '/staff/me',
  authenticateJwt,
  requireRoles('GATE_OPERATOR'),
  getStaffMeHandler
);

// QR Gate Verification endpoint (Protected: Gate Operators only)
v1Router.post(
  '/qr/verify',
  authenticateJwt,
  requireRoles('GATE_OPERATOR'),
  validateBody(verifyQrSchema),
  verifyQrHandler
);

// Admin Portal Authentication & Protected Management Endpoints
v1Router.post(
  '/admin/auth/login',
  validateBody(adminLoginSchema),
  adminLoginHandler
);
v1Router.get(
  '/admin/me',
  authenticateJwt,
  requireRoles('ADMIN'),
  getAdminMeHandler
);
v1Router.get(
  '/admin/dashboard',
  authenticateJwt,
  requireRoles('ADMIN'),
  getAdminDashboardHandler
);
v1Router.get(
  '/admin/staff',
  authenticateJwt,
  requireRoles('ADMIN'),
  listAdminStaffHandler
);
v1Router.post(
  '/admin/staff',
  authenticateJwt,
  requireRoles('ADMIN'),
  validateBody(createStaffSchema),
  createAdminStaffHandler
);
v1Router.patch(
  '/admin/staff/:id',
  authenticateJwt,
  requireRoles('ADMIN'),
  validateBody(updateStaffSchema),
  updateAdminStaffHandler
);
v1Router.post(
  '/admin/staff/:id/reset-password',
  authenticateJwt,
  requireRoles('ADMIN'),
  validateBody(resetStaffPasswordSchema),
  resetAdminStaffPasswordHandler
);
v1Router.get(
  '/admin/parking',
  authenticateJwt,
  requireRoles('ADMIN'),
  listAdminParkingHandler
);
v1Router.patch(
  '/admin/parking/lots/:id/status',
  authenticateJwt,
  requireRoles('ADMIN'),
  validateBody(updateLotStatusSchema),
  updateAdminLotStatusHandler
);
v1Router.get(
  '/admin/bookings',
  authenticateJwt,
  requireRoles('ADMIN'),
  listAdminBookingsHandler
);

// Public Parking Lots & Ghat Zones endpoints
v1Router.get('/parking/lots', getParkingLotsHandler);
v1Router.get('/parking/ghats', getGhatZonesHandler);
