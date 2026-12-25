import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { ThemeToggle } from "../components/Bits";
import { api } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { AGENT_META } from "../lib/agents";

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="authshell">
      <section className="auth-aside">
        <div className="blob b1" aria-hidden="true" /><div className="blob b2" aria-hidden="true" />
        <Link to="/" className="brand big"><span className="logo-mark" aria-hidden="true" />MarketMind</Link>
        <h2>Five analysts. One argument. A note you can check.</h2>
        <p>Ask about a listed Indian company and watch a bull, a bear, a quant, a macro analyst and a risk manager build their cases, then challenge each other.</p>
        <ul className="aside-agents" aria-hidden="true">
          {Object.entries(AGENT_META).map(([k, { Icon, color }]) => (
            <li key={k} style={{ background: color }}><Icon size={18} /></li>
          ))}
        </ul>
      </section>
      <section className="auth-form">
        <div className="auth-top">
          <Link to="/" className="linkbtn back"><ArrowLeft size={16} aria-hidden="true" /> Home</Link>
          <ThemeToggle />
        </div>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
        <p className="auth-foot">{footer}</p>
      </section>
    </div>
  );
}

function Field({ id, label, icon, ...rest }: { id: string; label: string; icon: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="inputicon">{icon}<input id={id} {...rest} /></div>
    </div>
  );
}

export function PasswordField({ id, label, value, onChange, autoComplete, hint }: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="inputicon">
        <LockKeyhole size={18} aria-hidden="true" />
        <input id={id} type={show ? "text" : "password"} value={value} required autoComplete={autoComplete}
               onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} />
        <button type="button" className="eye" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}>
          {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
    </div>
  );
}

export function LoginPage() {
  useTitle("Sign in");
  const { onAuthed } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await onAuthed(await api.login(email, password));
      navigate(from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to pick up where you left off." footer={<>New here? <Link to="/signup">Create an account</Link></>}>
      <form onSubmit={submit} noValidate>
        <Field id="email" label="Email" icon={<Mail size={18} aria-hidden="true" />} type="email" value={email} required autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
        <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="primary wide" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </AuthShell>
  );
}

export function SignupPage() {
  useTitle("Create account");
  const { onAuthed } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requireOtp, setRequireOtp] = useState(false);
  const [step, setStep] = useState<"details" | "otp">("details");
  const [otp, setOtp] = useState("");
  const [verifiedToken, setVerifiedToken] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.authConfig().then((c) => setRequireOtp(Boolean(c.email_verification))).catch(() => setRequireOtp(false));
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const sendCode = async () => {
    setBusy(true); setError(""); setInfo("");
    try {
      const res = await api.sendOtp(email.trim(), name.trim());
      setStep("otp");
      setVerifiedToken("");
      setOtp("");
      setCooldown(res.cooldown || 60);
      setInfo(`We sent a 6-digit code to ${email.trim()}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Enter your name."); return; }
    if (!email.trim()) { setError("Enter your email address."); return; }
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (requireOtp) {
      await sendCode();
      return;
    }
    setBusy(true); setError("");
    try {
      await onAuthed(await api.signup(name.trim(), email.trim(), password));
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const submitOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifiedToken && otp.length !== 6) {
      setError("Enter the 6-digit verification code from your email.");
      return;
    }
    setBusy(true); setError("");
    try {
      let token = verifiedToken;
      if (!token) {
        const res = await api.verifyOtp(email.trim(), otp);
        token = res.verification_token;
        setVerifiedToken(token);
      }
      await onAuthed(await api.signup(name.trim(), email.trim(), password, token));
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (step === "otp") {
    return (
      <AuthShell title="Verify your email" subtitle="Enter the 6-digit code we sent to finish creating your account."
                 footer={<>Already have an account? <Link to="/login">Sign in</Link></>}>
        <form onSubmit={submitOtp} noValidate>
          <p className="otp-sent"><ShieldCheck size={18} aria-hidden="true" /> <span>{info || `Code sent to ${email.trim()}.`}</span></p>
          <div className="field">
            <label htmlFor="otp">Verification code</label>
            <input
              id="otp"
              className="otp-input num"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              placeholder="000000"
              value={otp}
              disabled={Boolean(verifiedToken)}
              onChange={(e) => { setOtp(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
            />
            <p className="hint">The code expires in 10 minutes. Check your spam folder if you do not see it.</p>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="primary wide" disabled={busy || (!verifiedToken && otp.length !== 6)}>
            {busy ? "Verifying…" : "Verify & create account"}
          </button>
          <div className="otp-actions">
            <button type="button" className="linkbtn" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
            <button type="button" className="linkbtn" disabled={busy}
                    onClick={() => { setStep("details"); setOtp(""); setVerifiedToken(""); setError(""); setInfo(""); }}>
              Change email
            </button>
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="Free to use. Your watchlist, research and comparisons are saved to your account."
               footer={<>Already have an account? <Link to="/login">Sign in</Link></>}>
      <form onSubmit={submitDetails} noValidate>
        <Field id="name" label="Name" icon={<UserRound size={18} aria-hidden="true" />} value={name} required autoComplete="name" maxLength={80} onChange={(e) => setName(e.target.value)} />
        <Field id="email" label="Email" icon={<Mail size={18} aria-hidden="true" />} type="email" value={email} required autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
        <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" hint="At least 8 characters." />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="primary wide" disabled={busy || !name || !email || !password}>
          {busy ? (requireOtp ? "Sending code…" : "Creating account…") : (requireOtp ? "Send verification code" : "Create account")}
        </button>
      </form>
    </AuthShell>
  );
}
