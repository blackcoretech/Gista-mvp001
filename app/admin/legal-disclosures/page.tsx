"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import "./../admin.css";
import "./../admin-suite.css";

type Disclosure = {
  disclosure_id: string;
  post_id: string;
  account_id: string;
  username: string | null;
  display_name: string | null;
  email: string | null;
  post_created_at: string | null;
  audit_recorded: boolean;
};

const fieldStyle: React.CSSProperties = {
  width: "100%", padding: "12px 13px", borderRadius: 10,
  border: "1px solid var(--adm-border, #ded8e8)",
  background: "var(--adm-surface, #fff)", color: "var(--adm-text, #211b2b)",
  font: "inherit", marginTop: 7, boxSizing: "border-box",
};

export default function LegalDisclosurePage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [postId, setPostId] = useState("");
  const [authority, setAuthority] = useState("");
  const [reference, setReference] = useState("");
  const [legalBasis, setLegalBasis] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Disclosure | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/auth?returnTo=%2Fadmin%2Flegal-disclosures"); return; }
      const { data, error: roleError } = await supabase
        .from("gista_admins").select("role").eq("user_id", user.id).maybeSingle();
      if (!active) return;
      setIsOwner(!roleError && data?.role === "owner");
      setChecking(false);
    })();
    return () => { active = false; };
  }, [supabase, router]);

  async function disclose(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true); setError(""); setResult(null);
    const { data, error: rpcError } = await supabase.rpc("disclose_anonymous_post_identity", {
      p_post_id: postId.trim(),
      p_authority: authority.trim(),
      p_request_reference: reference.trim(),
      p_legal_basis: legalBasis.trim(),
      p_reason: reason.trim(),
      p_legal_review_confirmed: confirmed,
    });
    if (rpcError) setError(rpcError.message);
    else setResult(data as Disclosure);
    setBusy(false);
  }

  if (checking) return <main className="admin-page"><div className="admin-loading">Checking restricted access…</div></main>;
  if (!isOwner) return <main className="admin-page"><section className="admin-denied"><div className="admin-lock">🔒</div><h1>Restricted access</h1><p>Only the designated Gista owner can use the anonymous identity disclosure process.</p><Link href="/admin">Return to admin</Link></section></main>;

  return <main className="admin-page">
    <header className="admin-header">
      <Link className="admin-brand" href="/admin"><img className="admin-mark" src="/gista-icon.PNG" alt="" /><span>Gista <small>ADMIN</small></span></Link>
      <div className="admin-header-right"><span className="admin-role owner">Owner-only security tool</span><Link href="/admin">Dashboard</Link><Link href="/admin/users">User Management</Link></div>
    </header>
    <div className="admin-container" style={{maxWidth:820}}>
      <p className="admin-eyebrow">PRIVACY & LEGAL PROCESS</p>
      <h1 style={{color:"var(--adm-text)"}}>Anonymous identity disclosure</h1>
      <p className="admin-subtitle">Use only for a formally received request from an authorised authority after its legal basis and scope have been reviewed. This tool identifies the account behind one specific anonymous post; it does not provide a directory of anonymous users.</p>
      <section className="admin-item" style={{marginTop:22}}>
        <h2 style={{color:"var(--adm-text)"}}>Record the request</h2>
        <form onSubmit={disclose} style={{display:"grid",gap:14,marginTop:16}}>
          <label className="admin-field">Anonymous post ID
            <input required value={postId} onChange={e=>setPostId(e.target.value)} placeholder="Paste the UUID of the anonymous post" style={fieldStyle}/>
          </label>
          <label className="admin-field">Requesting authority
            <input required maxLength={200} value={authority} onChange={e=>setAuthority(e.target.value)} placeholder="Name of agency or authorised authority" style={fieldStyle}/>
          </label>
          <label className="admin-field">Official request reference
            <input required maxLength={200} value={reference} onChange={e=>setReference(e.target.value)} placeholder="Case / warrant / official reference number" style={fieldStyle}/>
          </label>
          <label className="admin-field">Legal basis and scope
            <textarea required minLength={5} maxLength={2000} value={legalBasis} onChange={e=>setLegalBasis(e.target.value)} placeholder="Describe the legal instrument, authority and scope relied upon." style={{...fieldStyle,minHeight:90,resize:"vertical"}}/>
          </label>
          <label className="admin-field">Reason for disclosure
            <textarea required minLength={10} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain why this specific account information is necessary and proportionate." style={{...fieldStyle,minHeight:90,resize:"vertical"}}/>
          </label>
          <label style={{display:"flex",alignItems:"flex-start",gap:10,color:"var(--adm-text)",fontSize:13,lineHeight:1.5}}>
            <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} style={{marginTop:3}}/>
            I confirm that the request and its legal basis have been reviewed and authorised for disclosure. I understand this action is logged.
          </label>
          {error&&<div className="admin-error">{error}</div>}
          <button type="submit" disabled={!confirmed||busy} style={{...{border:0,borderRadius:10,padding:"12px 16px",background:"#7c3aed",color:"#fff",fontWeight:800},opacity:(!confirmed||busy) ? 0.6 : 1,cursor:!confirmed||busy?"not-allowed":"pointer"}}>{busy?"Recording and retrieving…":"Record request & disclose identity"}</button>
        </form>
      </section>
      {result&&<section className="admin-item" style={{marginTop:18,borderColor:"#16a34a"}}>
        <div className="admin-status status-reviewed">Audit record created</div>
        <h2 style={{marginTop:12,color:"var(--adm-text)"}}>Linked account details</h2>
        <dl style={{display:"grid",gridTemplateColumns:"minmax(110px,160px) 1fr",gap:"10px 14px",color:"var(--adm-text)",fontSize:14,overflowWrap:"anywhere"}}>
          <dt>Username</dt><dd>{result.username? "@"+result.username:"Not set"}</dd>
          <dt>Display name</dt><dd>{result.display_name||"Not set"}</dd>
          <dt>Email</dt><dd>{result.email||"Not available"}</dd>
          <dt>Account ID</dt><dd><code>{result.account_id}</code></dd>
          <dt>Anonymous post ID</dt><dd><code>{result.post_id}</code></dd>
          <dt>Disclosure record</dt><dd><code>{result.disclosure_id}</code></dd>
          <dt>Audit saved</dt><dd>{result.audit_recorded?"Yes":"No"}</dd>
        </dl>
        <p className="admin-footnote">Keep this information confidential and disclose only what the verified request legally requires.</p>
      </section>}
      <p className="admin-footnote" style={{marginTop:18}}>Every successful disclosure stores the acting owner, post, requesting authority, reference, stated legal basis, reason and identity details in a private audit table. The audit table is not directly readable through the app’s public API.</p>
    </div>
  </main>;
}
