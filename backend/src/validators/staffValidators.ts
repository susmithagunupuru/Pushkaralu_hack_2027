import { z } from 'zod';

const rawStaffLoginSchema = z
  .object({
    identifier: z.string().trim().min(2).max(100).optional(),
    username: z.string().trim().min(2).max(100).optional(),
    mobileNumber: z.string().trim().min(10).max(20).optional(),
    password: z
      .string()
      .min(1, 'Password is required.')
      .max(128, 'Password is too long.'),
  })
  .superRefine((val, ctx) => {
    const id = val.identifier || val.username || val.mobileNumber;
    if (!id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['identifier'],
        message: 'Username, Staff ID, or mobile number is required.',
      });
    }
  })
  .transform((val) => ({
    identifier: (val.identifier || val.username || val.mobileNumber || '').trim(),
    password: val.password,
  }));

export const staffLoginSchema = rawStaffLoginSchema;

export type StaffLoginDto = z.infer<typeof staffLoginSchema>;
