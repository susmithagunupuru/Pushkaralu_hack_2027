import { z } from 'zod';

export const VEHICLE_TYPES = [
  'Car',
  'Two Wheeler',
  'SUV',
  'Van',
  'Bus',
  'Other',
] as const;

export const DESTINATION_GHATS = [
  'Pushkar Ghat',
  'Kotilingala Ghat',
  'Saraswati Ghat',
  'Gowthami Ghat',
  'Markandeya Ghat',
] as const;

const indianOrStandardPlateRegex = /^[A-Z0-9][A-Z0-9\s-]{4,14}[A-Z0-9]$/i;
const mobileRegex = /^\+?[0-9\s-]{10,16}$/;

const validatedMobileSchema = z
  .string()
  .trim()
  .regex(mobileRegex, 'Please enter a valid 10-to-15 digit mobile number.')
  .refine((val) => {
    const digits = val.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  }, 'Mobile number must contain between 10 and 15 digits.');

export const demoDriverLoginSchema = z.object({
  mobileNumber: validatedMobileSchema,
  preferredLanguage: z.enum(['en', 'te', 'hi']).optional().default('en'),
});

export const registerDriverSchema = z.object({
  vehicleNumber: z
    .string()
    .trim()
    .min(5, 'Vehicle registration number must be at least 5 characters.')
    .max(18, 'Vehicle registration number must not exceed 18 characters.')
    .regex(
      indianOrStandardPlateRegex,
      'Please enter a valid registration number (e.g. AP 39 TR 4821).'
    ),
  vehicleType: z.enum(VEHICLE_TYPES, {
    message: 'Please select a valid vehicle type.',
  }),
  passengers: z.coerce
    .number()
    .int('Passengers must be a whole number.')
    .min(1, 'At least 1 passenger is required.')
    .max(60, 'Passengers cannot exceed 60 per vehicle.'),
  mobileNumber: validatedMobileSchema.optional(),
  destinationGhat: z.enum(DESTINATION_GHATS, {
    message: 'Please select a valid Pushkaralu destination ghat.',
  }),
  currentLocation: z
    .string()
    .trim()
    .min(2, 'Current location or highway entry point is required.')
    .max(120, 'Location string is too long.'),
  originLat: z.coerce.number().min(-90).max(90).optional(),
  originLng: z.coerce.number().min(-180).max(180).optional(),
  preferredLanguage: z.enum(['en', 'te', 'hi']).optional().default('en'),
});

export const allocateBookingSchema = z.object({
  // driverId is ignored on the server and derived strictly from req.auth.driverId
  driverId: z.string().uuid('driverId must be a valid UUID.').optional(),
  vehicleId: z.string().uuid('vehicleId must be a valid UUID.'),
  passengers: z.coerce.number().int().min(1).max(60),
  destinationGhat: z.enum(DESTINATION_GHATS),
  currentLocation: z.string().trim().min(2).max(120),
  originLat: z.coerce.number().min(-90).max(90).optional(),
  originLng: z.coerce.number().min(-180).max(180).optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const verifyQrSchema = z.object({
  token: z.string().trim().min(10, 'Signed QR token is required.'),
  gateName: z.string().trim().min(2).max(100).optional(),
  mode: z.enum(['ENTRY', 'EXIT']).optional().default('ENTRY'),
  vehicleNumber: z.string().trim().min(5).max(18).optional(),
  expectedLotCode: z.string().trim().min(1).max(20).optional(),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const bookingHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(['RESERVED', 'OCCUPIED', 'COMPLETED', 'CANCELLED']).optional(),
});

export type DemoDriverLoginDto = z.infer<typeof demoDriverLoginSchema>;
export type RegisterDriverDto = z.infer<typeof registerDriverSchema>;
export type AllocateBookingDto = z.infer<typeof allocateBookingSchema>;
export type VerifyQrDto = z.infer<typeof verifyQrSchema>;
export type BookingHistoryQueryDto = z.infer<typeof bookingHistoryQuerySchema>;
