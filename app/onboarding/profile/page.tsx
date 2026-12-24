"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, CheckCircle2, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeInternalPath } from "@/lib/safe-redirect";
import "./profile-setup.css";

export default function ProfileSetupPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [returnTo, setReturnTo] = useState("/");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const destination = safeInternalPath(params.get("returnTo"), "/");
    setReturnTo(destination);
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/auth?mode=login");
        return;
      }
      if (!active) return;
      setUserId(user.id);
      const fallbackName = user.email?.split("@")[0] ?? "";
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("username,display_name,bio")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      if (profileError) setError("We couldn't load your profile. Please try again.");
      if (profile?.username) {
        router.replace(destination);
        return;
      }
      setDisplayName(profile?.display_name || fallbackName);
      setUsername(profile?.username ?? "");
      setBio(profile?.bio ?? "");
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router]);

  async function completeProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const cleanName = displayName.trim();
    const cleanUsername = username.trim().replace(/^@+/, "").toLowerCase();
    const cleanBio = bio.trim();
    if (!cleanName || cleanName.length > 60) {
      setError("Please enter a display name of 1–60 characters.");
      return;
    }
    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setError("Username must be 3–30 characters using letters, numbers, or underscores.");
      return;
    }
    if (cleanBio.length > 160) {
      setError("Your bio must be 160 characters or fewer.");
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({ display_name: cleanName, username: cleanUsername, bio: cleanBio })
      .eq("id", userId)
      .select("id")
      .maybeSingle();
    let saveError = updateError;
    if (!saveError && !updated) {
      const inserted = await supabase
        .from("profiles")
        .insert({ id: userId, display_name: cleanName, username: cleanUsername, bio: cleanBio })
        .select("id")
        .maybeSingle();
      saveError = inserted.error;
    }
    if (saveError) {
      setError(saveError.code === "23505" || /USERNAME_TAKEN|duplicate key/i.test(saveError.message)
        ? "This username is already taken. Try another one."
        : "Your profile couldn't be saved. Please try again.");
      setSaving(false);
      return;
    }
    router.replace(returnTo);
  }

  function skipForNow() {
    router.replace(returnTo);
  }

  if (loading) {
    return <main className="profile-setup-page"><section className="profile-setup-card"><div className="profile-setup-loading">Preparing your profile…</div></section></main>;
  }

  return (
    <main className="profile-setup-page">
      <section className="profile-setup-card">
        <div className="profile-setup-brand">
          <img src="/gista-logo%20.PNG" alt="Gista" width="48" height="48" />
          <span>Gista</span>
        </div>
        <div className="profile-setup-progress" aria-label="Step 2 of 3">
          <span className="done"><CheckCircle2 size={16}/> Create account</span>
          <span className="current"><b>2</b> Set up profile</span>
          <span><b>3</b> Start talking</span>
        </div>
        <div className="profile-setup-intro">
          <span className="profile-setup-eyebrow">ONE MORE STEP</span>
          <h1>Let's set up your profile</h1>
          <p>Give people a better sense of who you are when you join a conversation.</p>
        </div>
        <div className="profile-setup-avatar" aria-label="Profile photo can be added later">
          <div><UserRound size={32}/><span className="profile-setup-camera"><Camera size={14}/></span></div>
          <small>You can add a profile photo later</small>
        </div>
        <form onSubmit={completeProfile}>
          <label>Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} placeholder="Your name" autoComplete="name" required />
          </label>
          <label>Username
            <div className="profile-setup-username"><span>@</span><input value={username} onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} minLength={3} maxLength={30} placeholder="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required /></div>
            <small>Your unique Gista username. Use 3–30 letters, numbers or underscores.</small>
          </label>
          <label>Bio <span className="profile-setup-optional">Optional</span>
            <textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={160} placeholder="Tell people a little about yourself…" rows={3}/>
            <small className="profile-setup-count">{bio.length}/160</small>
          </label>
          {error && <p className="profile-setup-error" role="alert">{error}</p>}
          <button className="profile-setup-submit" type="submit" disabled={saving}>{saving ? "Saving profile…" : <>Complete profile <ArrowRight size={18}/></>}</button>
        </form>
        <button className="profile-setup-skip" type="button" onClick={skipForNow} disabled={saving}>Skip for now</button>
        <p className="profile-setup-note">You can update your profile anytime in Settings.</p>
      </section>
    </main>
  );
}
