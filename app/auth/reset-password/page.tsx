"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
          <label>New password<input type="password" autoComplete="new-password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} /></label>
          <label>Confirm password<input type="password" autoComplete="new-password" required minLength={6} value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
          <button className="primary" disabled={loading || checking || !hasRecoverySession}>{checking ? "Checking reset link…" : loading ? "Updating…" : "Update password"}</button>
        </form>
        {message && <div className="auth-message" role="status">{message}</div>}
        {!checking && !hasRecoverySession && <Link className="forgot" href="/auth/forgot-password">Request a new reset link</Link>}
      </div>
    </main>
  );
}