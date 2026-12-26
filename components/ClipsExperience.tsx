"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Clapperboard,Plus,Search,RefreshCw,Heart,MessageCircle,Repeat2,Share2,Users,Play} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import BottomNav from "@/components/BottomNav";
import s from "./ClipsExperience.module.css";

type Clip={id:string;user_id:string;storage_path:string;caption:string;created_at:string};
type ClipView=Clip&{videoUrl:string;username:string;displayName:string};

const topics=[["▶","For You"],["⚽","Football"],["😌","Memes"],["⌂","Campus"],["✦","Lifestyle"]];

export default function ClipsExperience(){
 const [clips,setClips]=useState<ClipView[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [activeTopic,setActiveTopic]=useState("For You");

 useEffect(()=>{
  let active=true;
  (async()=>{
   const supabase=createClient();
   const {data,error:fetchError}=await supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").order("created_at",{ascending:false}).limit(50);
   if(fetchError){if(active){setError("Clips couldn't be loaded. Try again.");setLoading(false)}return;}
   const rows=(data??[]) as Clip[];
   const ids=[...new Set(rows.map(x=>x.user_id))];
   const {data:profiles}=ids.length?await supabase.from("profiles").select("id,username,display_name").in("id",ids):{data:[] as {id:string;username:string|null;display_name:string|null}[]};
   const byId=new Map((profiles??[]).map(p=>[p.id,p]));
   const views=rows.map(c=>{const p=byId.get(c.user_id);return {...c,videoUrl:supabase.storage.from("gista-clips").getPublicUrl(c.storage_path).data.publicUrl,username:p?.username??"gista_user",displayName:p?.display_name??p?.username??"Gista user"}});
   if(active){setClips(views);setLoading(false)}
  })();
  return()=>{active=false};
 },[]);

 return <main className={s.page}>
  <header className={s.header}>
   <b>Clips</b>
   <div><Link href="/search" aria-label="Search"><Search/></Link><Link className={s.createClip} href="/clips/create"><Plus size={18}/><span>Create Clip</span></Link></div>
  </header>
  <nav className={s.topics} aria-label="Clip topics">
   {topics.map(([icon,label])=><button key={label} type="button" aria-pressed={activeTopic===label} className={activeTopic===label?s.topicActive:s.topic} onClick={()=>setActiveTopic(label)}><span>{icon}</span>{label}</button>)}
  </nav>
  {loading?<section className={s.empty}><p>Loading clips…</p></section>
  :error?<section className={s.empty}><p>{error}</p><button onClick={()=>window.location.reload()}><RefreshCw size={16}/> Try again</button></section>
  :clips.length===0?<section className={s.empty}><div className={s.emptyIcon}><Clapperboard size={34}/></div><h1>No clips yet</h1><p>Be the first to share a moment. Your clips will appear here once people start posting.</p><Link href="/clips/create" className={s.emptyButton}><Plus size={18}/> Create your first clip</Link></section>
  :<section className={s.feed}>
   {clips.map(clip=><article key={clip.id} className={s.clipPost}>
    <div className={s.videoFrame}>
     <video className={s.video} src={clip.videoUrl} autoPlay muted loop playsInline preload="auto" controls={false}/>
     <div className={s.videoShade}/>
     <div className={s.duration}>UP TO 2:00</div>
     <div className={s.videoText}>
      <div className={s.creator}><span className={s.avatar}>{clip.displayName.trim().slice(0,1).toUpperCase()}</span><strong>{clip.displayName}</strong><span>@{clip.username}</span></div>
      {clip.caption&&<p>{clip.caption}</p>}
     </div>
     <button className={s.playHint} type="button" aria-label="Open clip playback" onClick={e=>{const v=e.currentTarget.parentElement?.querySelector("video");if(v){if(v.paused)void v.play();else v.pause()}}}><Play size={24} fill="currentColor"/></button>
    </div>
    <div className={s.commentHighlight}><MessageCircle size={18}/><div><strong>Start the conversation</strong><span>Be the first to respond to this clip.</span></div><span className={s.commentCount}>0</span></div>
    <div className={s.joined}><Users size={18}/><strong>0 joined the conversation</strong></div>
    <div className={s.metrics} aria-label="Clip engagement metrics">
     <span><Heart size={18}/>0 Likes</span><span><MessageCircle size={18}/>0 Responses</span><span><Repeat2 size={18}/>0 Reposts</span><span><Share2 size={18}/>Share</span>
    </div>
   </article>)}
  </section>}
  <BottomNav active="clips"/>
 </main>
}
