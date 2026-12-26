"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Clapperboard,Plus,Search,RefreshCw} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import BottomNav from "@/components/BottomNav";
import s from "./ClipsExperience.module.css";
type Clip={id:string;user_id:string;storage_path:string;caption:string;created_at:string};
type ClipView=Clip&{videoUrl:string;username:string;displayName:string};
export default function ClipsExperience(){
 const [clips,setClips]=useState<ClipView[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let active=true;(async()=>{
  const supabase=createClient();
  const {data,error:fetchError}=await supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").order("created_at",{ascending:false}).limit(50);
  if(fetchError){if(active){setError("Clips couldn't be loaded. Pull to refresh or try again.");setLoading(false)}return;}
  const rows=(data??[]) as Clip[];
  const ids=[...new Set(rows.map(x=>x.user_id))];
  const {data:profiles}=ids.length?await supabase.from("profiles").select("id,username,display_name").in("id",ids):{data:[] as {id:string;username:string|null;display_name:string|null}[]};
  const byId=new Map((profiles??[]).map(p=>[p.id,p]));
  const views=rows.map(c=>{const p=byId.get(c.user_id);return {...c,videoUrl:supabase.storage.from("gista-clips").getPublicUrl(c.storage_path).data.publicUrl,username:p?.username??"gista_user",displayName:p?.display_name??p?.username??"Gista user"}});
  if(active){setClips(views);setLoading(false)}
 })();return()=>{active=false}},[]);
 return <main className={s.page}>
 <header className={s.header}><b>Clips</b><div><Link href="/search" aria-label="Search"><Search/></Link><Link className={s.createClip} href="/clips/create"><Plus size={18}/><span>Create Clip</span></Link></div></header>
 {loading?<section className={s.empty}><p>Loading clips…</p></section>:error?<section className={s.empty}><p>{error}</p><button onClick={()=>window.location.reload()}><RefreshCw size={16}/> Try again</button></section>:clips.length===0?<section className={s.empty}><div className={s.emptyIcon}><Clapperboard size={34}/></div><h1>No clips yet</h1><p>Be the first to share a moment. Your clips will appear here once people start posting.</p><Link href="/clips/create" className={s.emptyButton}><Plus size={18}/> Create your first clip</Link></section>:<section style={{padding:"12px 0 90px",display:"grid",gap:18}}>{clips.map(clip=><article key={clip.id} style={{borderBottom:"1px solid #8b70ad33",paddingBottom:16}}><video src={clip.videoUrl} controls playsInline preload="metadata" style={{width:"100%",maxHeight:"72vh",aspectRatio:"9/16",objectFit:"contain",background:"#09070d",borderRadius:16}}/><div style={{padding:"10px 4px 0"}}><b style={{fontSize:14}}>{clip.displayName}</b><span style={{fontSize:12,color:"#92899d",marginLeft:8}}>@{clip.username}</span>{clip.caption&&<p style={{fontSize:14,lineHeight:1.5,margin:"7px 0 0",whiteSpace:"pre-wrap"}}>{clip.caption}</p>}</div></article>)}</section>}
 <BottomNav active="clips"/></main>
}