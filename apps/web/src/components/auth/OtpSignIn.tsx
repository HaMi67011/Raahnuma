'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';

type OtpChannel = 'email' | 'phone';

export function OtpSignIn({ next }: { next: string }) {
  const router = useRouter();
  const {
    configured,
    sendEmailOtp,
    sendPhoneOtp,
    verifyEmailOtp,
    verifyPhoneOtp,
  } = useAuth();
  const [channel, setChannel] = useState<OtpChannel>('email');
  const [identifier, setIdentifier] = useState('');
  const [token, setToken] = useState('');
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reset = () => {
    setIdentifier('');
    setToken('');
    setPending(false);
    setError('');
    setNotice('');
  };

  const changeChannel = (value: OtpChannel) => {
    if (channel === value) return;
    setChannel(value);
    reset();
  };

  const sendCode = async () => {
    setError('');
    setNotice('');
    setLoading('send');
    const result = channel === 'email'
      ? await sendEmailOtp(identifier)
      : await sendPhoneOtp(identifier);

    if (result.error) {
      setError(result.error);
    } else {
      setPending(true);
      setNotice(channel === 'email'
        ? `If ${identifier.trim()} can be used, a code has been sent. Check your inbox.`
        : `If ${identifier.trim()} can be used, a code has been sent by SMS.`);
    }
    setLoading(null);
  };

  const verifyCode = async () => {
    setError('');
    setNotice('');
    setLoading('verify');
    const result = channel === 'email'
      ? await verifyEmailOtp(identifier, token)
      : await verifyPhoneOtp(identifier, token);

    if (result.error) {
      setError(result.error);
      setLoading(null);
      return;
    }

    setNotice('Verified successfully. Taking you to your account…');
    router.push(next);
    router.refresh();
    setLoading(null);
  };

  const isEmail = channel === 'email';
  const busy = loading !== null;

  return (
    <div className="mt-6 border-t border-line pt-6">
      <h2 className="text-sm font-bold text-ink">Or continue with a one-time code</h2>
      <p className="mt-1 text-xs text-muted">No password is needed for email or Pakistani mobile verification.</p>

      {!configured && (
        <p className="mt-3 text-xs text-muted" role="status">
          Email and phone verification are unavailable until Supabase is configured.
        </p>
      )}

      <div className="mt-4 flex gap-2 rounded-control bg-track p-1" role="tablist" aria-label="Verification method">
        <button
          type="button"
          role="tab"
          aria-selected={isEmail}
          aria-controls="otp-panel"
          className={`min-h-touch flex-1 rounded-control px-3 text-sm font-semibold ${isEmail ? 'bg-surface text-ink shadow-card' : 'text-muted'}`}
          onClick={() => changeChannel('email')}
          disabled={busy || !configured}
        >
          Email code
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isEmail}
          aria-controls="otp-panel"
          className={`min-h-touch flex-1 rounded-control px-3 text-sm font-semibold ${!isEmail ? 'bg-surface text-ink shadow-card' : 'text-muted'}`}
          onClick={() => changeChannel('phone')}
          disabled={busy || !configured}
        >
          Phone code
        </button>
      </div>

      <div id="otp-panel" role="tabpanel" className="mt-4">
        {error && <div className="info-box info-box-gap mb-4" role="alert"><p className="text-sm">{error}</p></div>}
        {notice && <div className="info-box info-box-gap mb-4" role="status"><p className="text-sm">{notice}</p></div>}

        {!pending ? (
          <form onSubmit={event => { event.preventDefault(); void sendCode(); }} className="space-y-3">
            <div>
              <label htmlFor="otp-identifier" className="label">{isEmail ? 'Email address' : 'Pakistani mobile number'}</label>
              <input
                id="otp-identifier"
                type={isEmail ? 'email' : 'tel'}
                inputMode={isEmail ? 'email' : 'tel'}
                autoComplete={isEmail ? 'email' : 'tel'}
                placeholder={isEmail ? 'you@example.com' : '0300 1234567'}
                className="input-field mt-1"
                value={identifier}
                onChange={event => setIdentifier(event.target.value)}
                required
                disabled={busy || !configured}
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy || !configured || !identifier.trim()}>
              {loading === 'send' ? 'Sending code…' : 'Send verification code'}
            </button>
          </form>
        ) : (
          <form onSubmit={event => { event.preventDefault(); void verifyCode(); }} className="space-y-3">
            <div>
              <label htmlFor="otp-token" className="label">Six-digit code</label>
              <input
                id="otp-token"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                className="input-field mt-1 text-center text-lg tracking-[0.35em]"
                value={token}
                onChange={event => setToken(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                disabled={busy || !configured}
              />
              <p className="mt-1 text-xs text-muted">Sent to {identifier.trim()}</p>
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy || !configured || token.length !== 6}>
              {loading === 'verify' ? 'Verifying…' : 'Verify and continue'}
            </button>
            <div className="flex items-center justify-between gap-3 text-sm">
              <button type="button" className="text-green hover:underline" onClick={() => void sendCode()} disabled={busy || !configured}>
                {loading === 'send' ? 'Sending…' : 'Resend code'}
              </button>
              <button type="button" className="text-muted hover:underline" onClick={reset} disabled={busy}>
                Change {isEmail ? 'email' : 'number'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
