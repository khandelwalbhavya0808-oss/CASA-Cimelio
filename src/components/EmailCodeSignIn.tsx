import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { SessionError, useSession } from '../lib/session';

/**
 * Passwordless sign-in with a 6-digit email code, built from the Consultation form's
 * fields and buttons. Used by "Your Commissions" and the atelier admin.
 */
export function EmailCodeSignIn({
  intro,
  submitLabel = 'Email me a sign-in code',
}: {
  intro: string;
  submitLabel?: string;
}) {
  const { sendCode, verifyCode, available } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(
        err instanceof SessionError ? err.message : 'We could not verify your email just now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const send = (target: string) =>
    run(async () => {
      await sendCode(target);
      setSentTo(target);
      setCode('');
      setResendAt(Date.now() + 30_000);
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = email.trim().toLowerCase();
    if (!sentTo) {
      void send(target);
      return;
    }
    void run(async () => {
      await verifyCode(sentTo, code);
    });
  };

  if (!available) {
    return (
      <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">
        Sign-in is momentarily unavailable. Please try again shortly.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <p className="font-body text-[14px] leading-[22px] text-on-surface-variant">{intro}</p>
      <div>
        <label
          htmlFor="cc-signin-email"
          className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5"
        >
          Email Address
        </label>
        <input
          id="cc-signin-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (sentTo) setSentTo(null);
          }}
          placeholder="patron@example.com"
          className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px]"
        />
      </div>

      {sentTo && (
        <div>
          <label
            htmlFor="cc-signin-code"
            className="block font-label text-[11px] font-semibold uppercase tracking-[1.2px] text-on-surface-variant pb-1.5"
          >
            6-Digit Code
          </label>
          <input
            id="cc-signin-code"
            type="text"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            className="w-full rounded-md border border-outline-variant bg-surface px-3.5 py-2.5 text-[14px] tabular-nums tracking-[0.3em]"
          />
          <p className="pt-2 font-body text-[12px] text-on-surface-variant">
            Sent to <strong className="text-on-surface">{sentTo}</strong>.{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (Date.now() >= resendAt) void send(sentTo);
              }}
              className="font-label text-[11px] font-semibold uppercase tracking-[1px] text-secondary hover:text-primary underline underline-offset-4 cursor-pointer"
            >
              Resend code
            </button>
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="font-body text-[12px] leading-[18px] text-error">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="w-full sm:w-fit inline-flex items-center justify-center gap-2 rounded-full bg-primary text-on-primary px-7 py-3.5 font-label text-[13px] font-semibold uppercase tracking-[0.8px] hover:bg-secondary transition-colors cursor-pointer"
      >
        <span>{sentTo ? 'Verify & Sign In' : submitLabel}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );
}
