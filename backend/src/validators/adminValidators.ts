import { z } from 'zod';

const mobileRegex = /^\+?[0-9\s-]{10,16}$/;

const validatedMobileSchema = z
  .string()
  .trim()
  .regex(mobileRegex, 'Please enter a valid 10-to-15 digit mobile number.')
  .refine((val) => {
    const digits = val.replace(/\D/g, '');
    return digits.length >= 10 && digits.length <= 15;
  }, 'Mobile number must contain between 10 and 15 digits.');

export const adminLoginSchema = z
  .object({
    identifier: z.string().trim().min(2).max(120).optional(),
    username: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().max(120).optional(),
    password: z
      .string()
      .min(1, 'Password is required.')
      .max(128, 'Password is too long.'),
  })
  .superRefine((val, ctx) => {
    const id = val.identifier || val.username || val.email;
    if (!id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identifier'],
        message: 'Username or email is required.',
      });
    }
  })
  .transform((val) => ({
    identifier: (val.identifier || val.username || val.email || '').trim(),
    password: val.password,
  }));

export const createStaffSchema = z
  .object({
    name: z.string().trim().min(2, 'Staff name is required.').max(100),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters.')
      .max(50)
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'Username may contain only letters, numbers, dots, underscores, and hyphens.'
      ),
    email: z.string().trim().email('Invalid email address.').max(120).optional().or(z.literal('')),
    mobileNumber: validatedMobileSchema,
    staffCode: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9-]+$/)
      .optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128),
    assignedLotId: z.string().uuid('Assigned parking lot ID must be a valid UUID.'),
    assignedGateName: z.string().trim().min(2).max(100).optional(),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    assignedLotId: z
      .string()
      .uuid('Assigned parking lot ID must be a valid UUID.')
      .nullable()
      .optional(),
    assignedGateName: z.string().trim().min(2).max(100).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (val) =>
      val.name !== undefined ||
      val.assignedLotId !== undefined ||
      val.assignedGateName !== undefined ||
      val.isActive !== undefined,
    { message: 'At least one field must be provided for update.' }
  );

export const resetStaffPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters.')
      .max(128),
  })
  .strict();

export const updateLotStatusSchema = z
  .object({
    status: z.enum(['OPERATIONAL', 'CLOSED', 'MAINTENANCE'], {
      message: 'Status must be OPERATIONAL, CLOSED, or MAINTENANCE.',
    }),
  })
  .strict();

export const adminBookingsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(['RESERVED', 'OCCUPIED', 'COMPLETED', 'CANCELLED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminLoginDto = z.infer<typeof adminLoginSchema>;
export type CreateStaffDto = z.infer<typeof createStaffSchema>;
export type UpdateStaffDto = z.infer<typeof updateStaffSchema>;
export type ResetStaffPasswordDto = z.infer<typeof resetStaffPasswordSchema>;
export type UpdateLotStatusDto = z.infer<typeof updateLotStatusSchema>;
export type AdminBookingsQueryDto = z.infer<typeof adminBookingsQuerySchema>;
