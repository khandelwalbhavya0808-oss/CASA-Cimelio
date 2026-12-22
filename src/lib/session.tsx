/**
 * Patron session: passwordless 6-digit email codes (Supabase Auth OTP, delivered by Resend
 * SMTP from hello@casacimelio.com). The same session unlocks checkout, the saved bag and
 * wishlist across devices, "Your Commissions", and — for allow-listed emails — the admin.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export interface Patron {
  id: string;
  email: string;
}

export interface SessionValue {
  /** null while signed out (or before the stored session is read). */
  patron: Patron | null;
  /** True once the stored session has been read; avoids flashing a sign-in form. */
  ready: boolean;
  available: boolean;
  sendCode: (email: string) => Promise<void>;
  verifyCode: (email: string, code: string) => Promise<Patron>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export class SessionError extends Error {}

function toPatron(session: Session | null): Patron | null {
  const u = session?.user;
  if (!u || u.is_anonymous || !u.email) return null;
  return { id: u.id, email: u.email.toLowerCase() };
}

function friendlyAuthError(err: { message?: string; status?: number; code?: string }): SessionError {
  const m = (err.message ?? '').toLowerCase();
  const code = err.code ?? '';
  if (err.status === 429 || code.includes('rate_limit') || m.includes('rate limit') || m.includes('security purposes')) {
    return new SessionError('Too many codes requested. Please wait a minute before trying again.');
  }
  if (code === 'email_address_invalid' || (m.includes('invalid') && m.includes('email address'))) {
    return new SessionError('Please enter a valid email address.');
  }
  if (code === 'otp_expired' || m.includes('expired') || m.includes('invalid')) {
    return new SessionError('That code is incorrect or has expired. Please check the latest email or request a new code.');
  }
  // Supabase could not hand the email to the mail provider: not the patron's fault.
  if (err.status === 500 || code === 'unexpected_failure' || m.includes('error sending')) {
    return new SessionError('We could not send your code just now. Please try again in a few minutes.');
  }
  return new SessionError('We could not verify your email just now. Please try again.');
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [patron, setPatron] = useState<Patron | null>(null);
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setPatron(toPatron(data.session));
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = toPatron(session);
      // Keep the same object while the identity is unchanged (token refreshes fire here too).
      setPatron((prev) => (prev?.id === next?.id && prev?.email === next?.email ? prev : next));
      setReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const sendCode = useCallback(async (email: string) => {
    if (!supabase) throw new SessionError('Sign-in is unavailable right now. Please try again shortly.');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    if (error) throw friendlyAuthError(error);
  }, []);

  const verifyCode = useCallback(async (email: string, code: string) => {
    if (!supabase) throw new SessionError('Sign-in is unavailable right now. Please try again shortly.');
    const token = code.replace(/\D/g, '');
    if (token.length !== 6) throw new SessionError('Please enter the 6-digit code from your email.');
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' });
    if (error) throw friendlyAuthError(error);
    const next = toPatron(data.session);
    if (!next) throw new SessionError('We could not verify your email just now. Please try again.');
    setPatron(next);
    return next;
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: 'local' });
    setPatron(null);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ patron, ready, available: Boolean(supabase), sendCode, verifyCode, signOut }),
    [patron, ready, sendCode, verifyCode, signOut]
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
}
