import { useState, type FormEvent } from 'react';
import { CloudCog, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Field } from '../components/ui';

type Mode = 'signin' | 'signup' | 'reset';

const friendly = (msg: string) => {
  if (/invalid login/i.test(msg)) return 'That email and password don’t match. Check them, or reset your password.';
  if (/not confirmed/i.test(msg)) return 'Confirm your email first: open the link we sent you, then sign in.';
  if (/already registered/i.test(msg)) return 'There’s already an account with that email. Sign in instead.';
  if (/rate limit/i.test(msg)) return 'Too many emails sent in the last hour. Try again a little later.';
  if (/password/i.test(msg) && /6|short|weak/i.test(msg)) return 'Use a password of at least 8 characters.';
  if (/fetch|network/i.test(msg)) return 'Can’t reach the server. Check your connection and try again.';
  return msg;
};

export default function SignInPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const redirect = window.location.origin;
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('password too short');
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        if (!data.session) setNotice(`We sent a confirmation link to ${email}. Open it on this device, then sign in.`);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect });
        if (error) throw error;
        setNotice(`If ${email} has an account, a reset link is on its way.`);
      }
    } catch (err) {
      setError(friendly(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  const title = { signin: 'Sign in', signup: 'Create your account', reset: 'Reset your password' }[mode];
  const cta = { signin: 'Sign in', signup: 'Create account', reset: 'Send reset link' }[mode];

  return (
    <div className="auth-wrap">
      <form className="card auth-card stack" onSubmit={submit}>
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark"><Wrench size={17} strokeWidth={2.6} /></div>
          Garage
        </div>
        <div>
          <h1 style={{ fontSize: 24 }}>{title}</h1>
          <p className="dim small" style={{ marginTop: 6 }}>
            Your cars, service history and manuals, on your laptop and your phone.
          </p>
        </div>
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {mode !== 'reset' && (
          <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
            <input
              className="input"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              minLength={mode === 'signup' ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        )}
        {error && <div className="banner bad small" role="alert">{error}</div>}
        {notice && <div className="banner small" role="status">{notice}</div>}
        <button className="btn primary lg" disabled={busy}>{busy ? 'One moment…' : cta}</button>
        <div className="row wrap small" style={{ justifyContent: 'space-between' }}>
          {mode === 'signin' ? (
            <>
              <button type="button" className="btn ghost sm" onClick={() => setMode('signup')}>New here? Create an account</button>
              <button type="button" className="btn ghost sm" onClick={() => setMode('reset')}>Forgot password?</button>
            </>
          ) : (
            <button type="button" className="btn ghost sm" onClick={() => setMode('signin')}>Back to sign in</button>
          )}
        </div>
        <p className="faint small row" style={{ gap: 6 }}><CloudCog size={14} /> Signed in, your data syncs to every device you use.</p>
      </form>
    </div>
  );
}

/** Shown after following a password-reset link. */
export function NewPasswordPage({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(friendly(error.message));
    else onDone();
  };
  return (
    <div className="auth-wrap">
      <form className="card auth-card stack" onSubmit={save}>
        <h1 style={{ fontSize: 24 }}>Choose a new password</h1>
        <Field label="New password" hint="At least 8 characters.">
          <input className="input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <div className="banner bad small" role="alert">{error}</div>}
        <button className="btn primary lg" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </div>
  );
}
