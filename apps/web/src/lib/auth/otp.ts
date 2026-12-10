import { z } from 'zod';
import { normalizePakistanPhone } from './phone';

const emailSchema = z.string()
  .trim()
  .max(254)
  .pipe(z.string().email())
  .transform(value => value.toLowerCase());

const phoneSchema = z.string().trim().min(1).transform((value, context) => {
  const normalized = normalizePakistanPhone(value);
  if (!normalized) {
    context.addIssue({
      code: 'custom',
      message: 'Enter a valid Pakistani mobile number.',
    });
    return z.NEVER;
  }
  return normalized;
});

const tokenSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit code.');

export const SendOtpSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('email'), email: emailSchema }),
  z.object({ method: z.literal('phone'), phone: phoneSchema }),
]);

export const VerifyOtpSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('email'), email: emailSchema, token: tokenSchema }),
  z.object({ method: z.literal('phone'), phone: phoneSchema, token: tokenSchema }),
]);

export type OtpMethod = z.infer<typeof SendOtpSchema>['method'];

export interface OtpProviderError {
  code?: string;
  message?: string;
  status?: number;
}

interface MappedOtpError {
  status: number;
  message: string;
}

const RATE_LIMIT_CODES = new Set([
  'over_email_send_rate_limit',
  'over_sms_send_rate_limit',
  'over_request_rate_limit',
  'too_many_requests',
]);

function isRateLimited(error: OtpProviderError): boolean {
  const code = error.code?.toLowerCase() ?? '';
  const message = error.message?.toLowerCase() ?? '';
  return error.status === 429
    || RATE_LIMIT_CODES.has(code)
    || message.includes('rate limit')
    || message.includes('too many requests');
}

export function mapOtpSendError(error: OtpProviderError): MappedOtpError {
  if (isRateLimited(error)) {
    return { status: 429, message: 'Too many requests. Please wait before trying again.' };
  }

  const details = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  if (/disabled|not enabled|unsupported|signups?_disabled|provider.*(?:unavailable|not configured)/.test(details)) {
    return { status: 503, message: 'Verification is currently unavailable for this sign-in method.' };
  }

  return { status: 502, message: 'Unable to send a verification code right now.' };
}

export function mapOtpVerifyError(error: OtpProviderError): MappedOtpError {
  if (isRateLimited(error)) {
    return { status: 429, message: 'Too many requests. Please wait before trying again.' };
  }

  const details = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  if (/otp_expired|invalid.*(?:otp|token|code)|expired.*(?:otp|token|code)|token.*expired/.test(details)
    || error.status === 400
    || error.status === 401
    || error.status === 404
    || error.status === 422) {
    return { status: 400, message: 'That code is invalid or expired. Request a new code and try again.' };
  }

  return { status: 502, message: 'Unable to verify the code right now.' };
}
