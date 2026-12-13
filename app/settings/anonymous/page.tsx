"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type AnonymousPost = { id:string; body:string|null; content_type:string; media_url:string|null; created_at:string; anonymous_alias:string|null; anonymous_avatar_color:string|null; anonymous_review_status:string; moderation_status:string };

export default function MyAnonymousPostsPage(){
  const supabase=useMemo(()=>createClient(),[]);
  const [posts,setPosts]=useState<AnonymousPost[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const load=useCallback(async()=>{
    setError("");
    const {data:{user}}=await supabase.auth.getUser();
    if(!user){setError("Please log in to view your anonymous posts.");setLoading(false);return;}
    const {data,error}=await supabase.rpc("get_my_anonymous_posts");
    if(error)setError(error.message);
    else setPosts((data??[]) as AnonymousPost[]);
    setLoading(false);
  },[supabase]);
  useEffect(()=>{void load()},[load]);
  const label=(post:AnonymousPost)=>post.moderation_status==="removed"?"Removed by moderation":"Published";
  const explanation=(post:AnonymousPost)=>post.moderation_status==="removed"?"This post was removed because it was found to violate Gista’s Community Guidelines. Contact support if you believe this was a mistake.":"Your anonymous post is published. It may be removed later if it violates Gista’s Community Guidelines.";
  return <main className="content">
    <header className="simple-header"><Link href="/settings">‹ Settings</Link><strong>My Anonymous Posts</strong><button onClick={()=>{setLoading(true);void load()}}>Refresh</button></header>
    <div className="feed">
      <section className="create-card"><h2>Your anonymous posts</h2><p>Only you can see this list. Your identity stays separate from the public anonymous post.</p></section>
      {loading?<section className="create-card">Loading your anonymous posts…</section>:error?<section className="create-card"><p className="auth-message">{error}</p></section>:posts.length===0?<section className="create-card"><h3>No anonymous posts yet</h3><p>Your anonymous posts will appear here after you publish them.</p></section>:posts.map(post=><article className="create-card" key={post.id}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
          <span style={{width:42,height:42,borderRadius:"50%",background:post.anonymous_avatar_color||"#7B2FFF",display:"grid",placeItems:"center",fontSize:20}}>👻</span>
          <div style={{flex:1}}><strong style={{color:"#7B2FFF"}}>{post.anonymous_alias||"Anonymous"}</strong><div style={{fontSize:12,color:"#898391"}}>{new Date(post.created_at).toLocaleString()}</div></div>
          <span style={{fontSize:12,fontWeight:750,color:post.moderation_status==="removed"?"#b42318":"#16834a"}}>{label(post)}</span>
        </div>
        {post.body&&<p style={{whiteSpace:"pre-wrap"}}>{post.body}</p>}
        {post.content_type==="photo"&&post.media_url&&<img src={post.media_url} alt="Your anonymous post" style={{width:"100%",height:"auto",borderRadius:12}}/>}
        <p style={{fontSize:13,color:"#77727f",marginBottom:0}}>{explanation(post)}</p>
      </article>)}
    </div>
  </main>
}
