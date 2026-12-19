import { z } from 'zod';
import { MODULE_KEYS } from '../config/modules.js';

const moduleList = z.array(z.enum(MODULE_KEYS)).max(MODULE_KEYS.length);

export const createCourseSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(2000).optional(),
    timezone: z.string().min(1).max(64).optional(),
    enabledModules: moduleList.optional(),
  }),
});

export const updateCourseSchema = z.object({
  body: z
    .object({
      title: z.string().trim().min(1).max(140).optional(),
      description: z.string().trim().max(2000).optional(),
      status: z.enum(['active', 'archived']).optional(),
      timezone: z.string().min(1).max(64).optional(),
      enabledModules: moduleList.optional(),
    })
    .refine((b) => Object.keys(b).length > 0, { message: 'No fields to update' }),
});

export const listCoursesSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const listMembersSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    role: z.enum(['teacher', 'student']).optional(),
    status: z.enum(['active', 'removed']).default('active'),
  }),
});

export const enrollSchema = z.object({
  body: z.object({
    emails: z.array(z.string().email()).min(1).max(500),
    role: z.enum(['teacher', 'student']).default('student'),
  }),
});
