"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setHasRecoverySession(!!data.session);
      setChecking(false);
      if (!data.session) setMessage("This reset link is invalid or has expired. Please request a new reset link.");
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setHasRecoverySession(true);
        setMessage("");
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setMessage("Passwords do not match."); return; }
    if (!hasRecoverySession) { setMessage("Your reset session is missing. Please request a fresh reset link."); return; }
    setLoading(true);
    const { error } = await createClient().auth.updateUser({ password });
    setMessage(error?.message ?? "Password updated successfully. You can now log in.");
    setLoading(false);
    if (!error) setTimeout(() => router.replace("/auth?mode=login"), 900);
  }

  const eyeIcon = (visible: boolean) => visible ? (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 002.8 2.8" />
      <path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.2-2.3 3.3" />
      <path d="M6.2 6.2C3.9 7.7 2.7 10 2.5 12c.5 1.3 3.8 7 9.5 7 1.1 0 2.1-.2 3-.6" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand">
          <img className="auth-brand-logo" src="/gista-logo%20.PNG" alt="Gista" width="72" height="72" />
          <span>Gista</span>
        </div>
        <h1>Set a new password</h1>
        <p>Choose a new password for your Gista account.</p>
        <form onSubmit={submit}>
          <label>New password
            <div style={{ position: "relative" }}>
              <input type={showPassword ? "text" : "password"} autoComplete="new-password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} style={{ paddingRight: 50 }} />
              <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Hide new password" : "Show new password"} aria-pressed={showPassword} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", width: 36, height: 36, display: "grid", placeItems: "center", color: "#77727f", borderRadius: 8 }}>
                {eyeIcon(showPassword)}
              </button>
            </div>
          </label>
          <label>Confirm password
            <div style={{ position: "relative" }}>
              <input type={showConfirm ? "text" : "password"} autoComplete="new-password" required minLength={6} value={confirm} onChange={e => setConfirm(e.target.value)} style={{ paddingRight: 50 }} />
              <button type="button" onClick={() => setShowConfirm(value => !value)} aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirm} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", width: 36, height: 36, display: "grid", placeItems: "center", color: "#77727f", borderRadius: 8 }}>
                {eyeIcon(showConfirm)}
              </button>
            </div>
          </label>
          <button className="primary" disabled={loading || checking || !hasRecoverySession}>{checking ? "Checking reset link…" : loading ? "Updating…" : "Update password"}</button>
        </form>
        {message && <div className="auth-message" role="status">{message}</div>}
        {!checking && !hasRecoverySession && <Link className="forgot" href="/auth/forgot-password">Request a new reset link</Link>}
      </div>
    </main>
  );
}
