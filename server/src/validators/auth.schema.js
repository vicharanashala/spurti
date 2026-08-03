import { z } from 'zod';

// Public self-signup is limited to student/teacher; admin accounts are created only by
// seeding or by an existing admin, so the role enum here deliberately excludes 'admin'.
export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Name is required').max(120),
    email: z.string().email().toLowerCase(),
    password: z.string().min(8, 'Password must be at least 8 characters').max(200),
    role: z.enum(['student', 'teacher']).default('student'),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().email().toLowerCase(),
    password: z.string().min(1),
  }),
});

export const refreshSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(10),
  }),
});
