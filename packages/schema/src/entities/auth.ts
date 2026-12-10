import { z } from "zod";

export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  email_confirmed_at: z.string().datetime().nullable(),
  phone: z.string().nullable(),
  phone_confirmed_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  last_sign_in_at: z.string().datetime().nullable(),
  app_metadata: z.record(z.string(), z.unknown()).default({}),
  user_metadata: z.record(z.string(), z.unknown()).default({}),
});

export const UserProfileSchema = z.object({
  id: z.string().uuid(), // links to auth.users.id
  user_id: z.string().uuid(),
  full_name: z.string().max(100).nullable(),
  fsc_group: z.enum(["pre_engineering", "ics", "pre_medical", "commerce", "arts", "other"]).nullable(),
  matric_year: z.number().int().min(2015).max(2030).nullable(),
  matric_marks: z.number().int().min(0).max(1100).nullable(),
  matric_total: z.number().int().min(0).max(1100).nullable(),
  fsc_year: z.number().int().min(2015).max(2030).nullable(),
  fsc_marks: z.number().int().min(0).max(1100).nullable(),
  fsc_total: z.number().int().min(0).max(1100).nullable(),
  domicile: z.string().max(50).nullable(),
  cnic: z.string().max(15).nullable(), // encrypted at rest in production
  phone: z.string().max(20).nullable(),
  city: z.string().max(50).nullable(),
  preferred_language: z.enum(["en", "ur"]).default("en"),
  marketing_consent: z.boolean().default(false),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});

export const AuthSessionSchema = z.object({
  user_id: z.string().uuid(),
  session_id: z.string().uuid(),
  device_id: z.string().nullable(),
  ip_address: z.string().nullable(),
  user_agent: z.string().nullable(),
  created_at: z.string().datetime(),
  expires_at: z.string().datetime(),
  revoked_at: z.string().datetime().nullable(),
});

export const PasswordResetSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  token_hash: z.string(),
  expires_at: z.string().datetime(),
  used_at: z.string().datetime().nullable(),
  created_at: z.string().datetime(),
});

export type User = z.infer<typeof UserSchema>;
export type UserProfile = z.infer<typeof UserProfileSchema>;
export type AuthSession = z.infer<typeof AuthSessionSchema>;
export type PasswordReset = z.infer<typeof PasswordResetSchema>;