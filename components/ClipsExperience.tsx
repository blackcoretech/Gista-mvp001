"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Clapperboard,Plus,Search,RefreshCw,Heart,MessageCircle,Repeat2,Share2,Users,Play,Pause,Send,Volume2,VolumeX,Flag,EyeOff,MoreHorizontal} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import s from "./ClipsExperience.module.css";

type Clip={id:string;user_id:string;storage_path:string;caption:string;created_at:string};
type ResponseRow={id:string;clip_id:string;author_id:string;body:string;created_at:string};
type ClipView=Clip&{videoUrl:string;username:string;displayName:string;likes:number;responses:number;reposts:number;shares:number;joined:number;liked:boolean;reposted:boolean;topResponse?:string;topResponder?:string};
const topics=[["▶","For You"],["⚽","Football"],["😌","Memes"],["⌂","Campus"],["✦","Lifestyle"]];

export default function ClipsExperience(){
 const [clips,setClips]=useState<ClipView[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [activeTopic,setActiveTopic]=useState("For You");
 const [replyTo,setReplyTo]=useState<string|null>(null);
 const [replyText,setReplyText]=useState("");
 const [busy,setBusy]=useState<string|null>(null);
 const [playing,setPlaying]=useState<Record<string,boolean>>({});
 const [muted,setMuted]=useState<Record<string,boolean>>({});
 const [activeIndex,setActiveIndex]=useState(0);
 const [menuClip,setMenuClip]=useState<string|null>(null);
 const [reportClip,setReportClip]=useState<string|null>(null);
 const [reportReason,setReportReason]=useState("Inappropriate content");
 const [reportDetails,setReportDetails]=useState("");
 const feedRef=useRef<HTMLElement|null>(null);
 const videoRefs=useRef<Record<string,HTMLVideoElement|null>>({});

 const loadClips=useCallback(async()=>{
  const supabase=createClient();
  const {data,error:fetchError}=await supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").order("created_at",{ascending:false}).limit(50);
  if(fetchError)throw fetchError;
  const rows=(data??[]) as Clip[];
  const ids=[...new Set(rows.map(x=>x.user_id))];
  const {data:profiles}=ids.length?await supabase.from("profiles").select("id,username,display_name").in("id",ids):{data:[] as {id:string;username:string|null;display_name:string|null}[]};
  const byId=new Map((profiles??[]).map(p=>[p.id,p]));
  const clipIds=rows.map(c=>c.id);
  const {data:sessionResult}=await supabase.auth.getSession();
  const viewerId=sessionResult.session?.user.id;
  const {data:hiddenRows}=viewerId?await supabase.from("clip_hides").select("clip_id").eq("user_id",viewerId):{data:[] as {clip_id:string}[]};
  const hiddenSet=new Set((hiddenRows??[]).map(x=>x.clip_id));
  const visibleRows=rows.filter(x=>!hiddenSet.has(x.id));
  if(!clipIds.length){setClips([]);return;}
  const [{data:likes},{data:responses},{data:reposts},{data:shares},{data:sessionData}]=await Promise.all([
   supabase.from("clip_likes").select("clip_id,user_id").in("clip_id",clipIds),
   supabase.from("clip_responses").select("id,clip_id,author_id,body,created_at").in("clip_id",clipIds).order("created_at",{ascending:false}),
   supabase.from("clip_reposts").select("clip_id,user_id").in("clip_id",clipIds),
   supabase.from("clip_shares").select("clip_id,user_id").in("clip_id",clipIds),
   supabase.auth.getSession()
  ]);
  const userId=sessionData?.session?.user?.id;
  const responseRows=(responses??[]) as ResponseRow[];
  const responseAuthorIds=[...new Set(responseRows.map(x=>x.author_id))];
  const {data:responseProfiles}=responseAuthorIds.length?await supabase.from("profiles").select("id,username,display_name").in("id",responseAuthorIds):{data:[] as {id:string;username:string|null;display_name:string|null}[]};
  const responseById=new Map((responseProfiles??[]).map(p=>[p.id,p]));
  setClips(visibleRows.map(c=>{
   const clipLikes=(likes??[]).filter(x=>x.clip_id===c.id);
   const clipResponses=responseRows.filter(x=>x.clip_id===c.id);
   const clipReposts=(reposts??[]).filter(x=>x.clip_id===c.id);
   const clipShares=(shares??[]).filter(x=>x.clip_id===c.id);
   const participants=new Set([...clipLikes.map(x=>x.user_id),...clipResponses.map(x=>x.author_id),...clipReposts.map(x=>x.user_id)]);
   const top=clipResponses[0];
   const topProfile=top?responseById.get(top.author_id):undefined;
   const p=byId.get(c.user_id);
   return {...c,videoUrl:supabase.storage.from("gista-clips").getPublicUrl(c.storage_path).data.publicUrl,username:p?.username??"gista_user",displayName:p?.display_name??p?.username??"Gista user",likes:clipLikes.length,responses:clipResponses.length,reposts:clipReposts.length,shares:clipShares.length,joined:participants.size,liked:!!userId&&clipLikes.some(x=>x.user_id===userId),reposted:!!userId&&clipReposts.some(x=>x.user_id===userId),topResponse:top?.body,topResponder:topProfile?.display_name??topProfile?.username??"Gista user"};
  }));
 },[]);

 useEffect(()=>{let active=true;(async()=>{try{await loadClips()}catch{if(active)setError("Clips couldn't be loaded. Try again.")}finally{if(active)setLoading(false)}})();return()=>{active=false}},[loadClips]);

 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>{
   entries.forEach(entry=>{
    const video=entry.target as HTMLVideoElement;
    if(entry.isIntersecting&&entry.intersectionRatio>.65){video.muted=muted[video.dataset.clipId??""]??true;void video.play().catch(()=>{});}
    else video.pause();
   });
  },{threshold:[.2,.65,.9]});
  Object.values(videoRefs.current).forEach(v=>{if(v)observer.observe(v)});
  return()=>observer.disconnect();
 },[clips,muted]);

 async function hideClip(clip:ClipView){try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_hides").insert({clip_id:clip.id,user_id:userId});if(e)throw e;setMenuClip(null);await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't hide clip.")}}
 async function reportThisClip(clip:ClipView){try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_reports").insert({clip_id:clip.id,reporter_id:userId,reason:reportReason,details:reportDetails.trim()||null});if(e)throw e;setReportClip(null);setReportDetails("");setMenuClip(null);setError("Thanks. Your report has been sent to Gista moderation.")}catch(e){setError(e instanceof Error?e.message:"Couldn't submit report.")}}
 async function requireUser(){const supabase=createClient();const {data:{session}}=await supabase.auth.getSession();if(!session?.user)throw new Error("Sign in to engage with Clips.");return {supabase,userId:session.user.id};}
 async function toggleLike(clip:ClipView){setBusy(clip.id+"like");try{const {supabase,userId}=await requireUser();if(clip.liked)await supabase.from("clip_likes").delete().eq("clip_id",clip.id).eq("user_id",userId);else await supabase.from("clip_likes").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't update like.")}finally{setBusy(null)}}
 async function toggleRepost(clip:ClipView){setBusy(clip.id+"repost");try{const {supabase,userId}=await requireUser();if(clip.reposted)await supabase.from("clip_reposts").delete().eq("clip_id",clip.id).eq("user_id",userId);else await supabase.from("clip_reposts").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't update repost.")}finally{setBusy(null)}}
 async function submitResponse(clip:ClipView){if(!replyText.trim())return;setBusy(clip.id+"response");try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_responses").insert({clip_id:clip.id,author_id:userId,body:replyText.trim()});if(e)throw e;setReplyText("");setReplyTo(null);await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't send response.")}finally{setBusy(null)}}
 async function shareClip(clip:ClipView){const url=window.location.origin+"/clips";try{if(navigator.share)await navigator.share({title:"Gista Clip",text:clip.caption,url});else await navigator.clipboard.writeText(url);const {supabase,userId}=await requireUser();await supabase.from("clip_shares").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){if(e instanceof Error&&e.name==="AbortError")return;setError(e instanceof Error?e.message:"Couldn't share clip.")}}

 return <main className={s.page}>
  <header className={s.header}><b>Clips</b><div><Link href="/search" aria-label="Search"><Search/></Link><Link className={s.createClip} href="/clips/create"><Plus size={18}/><span>Create Clip</span></Link></div></header>
  <nav className={s.topics} aria-label="Clip topics">{topics.map(([icon,label])=><button key={label} type="button" aria-pressed={activeTopic===label} className={activeTopic===label?s.topicActive:s.topic} onClick={()=>setActiveTopic(label)}><span>{icon}</span>{label}</button>)}</nav>
  {loading?<section className={s.empty}><p>Loading clips…</p></section>:error&&clips.length===0?<section className={s.empty}><p>{error}</p><button onClick={()=>{setError("");setLoading(true);void loadClips().finally(()=>setLoading(false))}}><RefreshCw size={16}/> Try again</button></section>:clips.length===0?<section className={s.empty}><div className={s.emptyIcon}><Clapperboard size={34}/></div><h1>No clips yet</h1><p>Be the first to share a moment. Your clips will appear here once people start posting.</p><Link href="/clips/create" className={s.emptyButton}><Plus size={18}/> Create your first clip</Link></section>
  :<section ref={feedRef} className={s.horizontalFeed} aria-label="Clips. Swipe left or right to browse." onScroll={e=>{const el=e.currentTarget;setActiveIndex(Math.round(el.scrollLeft/el.clientWidth))}}>
   {clips.map(clip=><article key={clip.id} className={s.clipSlide}>
    <div className={s.videoFrame}>
     <video data-clip-id={clip.id} ref={el=>{videoRefs.current[clip.id]=el}} className={s.video} src={clip.videoUrl} muted={muted[clip.id]??true} playsInline loop preload="metadata" onPlay={()=>setPlaying(p=>({...p,[clip.id]:true}))} onPause={()=>setPlaying(p=>({...p,[clip.id]:false}))} onClick={e=>{const v=e.currentTarget;if(v.paused){v.muted=false;setMuted(p=>({...p,[clip.id]:false}));void v.play().catch(()=>{});}else v.pause();}}/>
     <div className={s.videoShade}/>
     <div className={s.duration}>UP TO 2:00</div>
     <button type="button" className={s.soundButton} aria-label={muted[clip.id]===false?"Mute clip":"Turn sound on"} onClick={()=>{const v=videoRefs.current[clip.id];if(v){const next=!(muted[clip.id]??true);v.muted=next;setMuted(p=>({...p,[clip.id]:next}));if(v.paused)void v.play().catch(()=>{});}}}>{muted[clip.id]===false?<Volume2 size={21}/>:<VolumeX size={21}/>}</button>
     <button type="button" className={s.moreButton} aria-label="Clip options" onClick={()=>setMenuClip(menuClip===clip.id?null:clip.id)}><MoreHorizontal size={22}/></button>
     {menuClip===clip.id&&<div className={s.clipMenu}><button type="button" onClick={()=>void hideClip(clip)}><EyeOff size={17}/> Hide this clip</button><button type="button" onClick={()=>setReportClip(clip.id)}><Flag size={17}/> Report clip</button></div>}
     <button className={s.playHint} type="button" aria-label="Play or pause clip" onClick={()=>{const v=videoRefs.current[clip.id];if(v){if(v.paused)void v.play();else v.pause()}}}>{playing[clip.id]?<Pause size={25} fill="currentColor"/>:<Play size={25} fill="currentColor"/>}</button>
     <div className={s.videoText}><div className={s.creator}><span className={s.avatar}>{clip.displayName.trim().slice(0,1).toUpperCase()}</span><strong>{clip.displayName}</strong><span>@{clip.username}</span></div>{clip.caption&&<p>{clip.caption}</p>}</div>
    </div>
    {reportClip===clip.id&&<form className={s.reportForm} onSubmit={e=>{e.preventDefault();void reportThisClip(clip)}}><strong>Report this clip</strong><select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option>Inappropriate content</option><option>Harassment or bullying</option><option>Hate or discrimination</option><option>Violence or dangerous acts</option><option>Spam or misleading</option><option>Copyright concern</option><option>Other</option></select><textarea value={reportDetails} onChange={e=>setReportDetails(e.target.value)} maxLength={1000} placeholder="Add details (optional)"/><div><button type="button" onClick={()=>setReportClip(null)}>Cancel</button><button type="submit">Submit report</button></div></form>}
    {replyTo===clip.id&&<form className={s.replyForm} onSubmit={e=>{e.preventDefault();void submitResponse(clip)}}><input value={replyText} onChange={e=>setReplyText(e.target.value)} maxLength={1000} placeholder="Add your response…" aria-label="Your response"/><button type="submit" disabled={!replyText.trim()||busy===clip.id+"response"}><Send size={17}/></button></form>}
    <button type="button" className={s.commentHighlight} onClick={()=>setReplyTo(replyTo===clip.id?null:clip.id)}><MessageCircle size={19}/><span className={s.commentCopy}><strong>{clip.topResponder??"Start the conversation"}</strong><span>{clip.topResponse??"Be the first to respond to this clip."}</span></span><b>{clip.responses}</b></button>
    <div className={s.joined}><Users size={19}/><strong>{clip.joined} joined the conversation</strong></div>
    <div className={s.metrics}><button type="button" onClick={()=>void toggleLike(clip)} disabled={busy===clip.id+"like"}><Heart size={19} fill={clip.liked?"#7022d9":"none"}/>{clip.likes}</button><button type="button" onClick={()=>setReplyTo(replyTo===clip.id?null:clip.id)}><MessageCircle size={19}/>{clip.responses}</button><button type="button" onClick={()=>void toggleRepost(clip)} disabled={busy===clip.id+"repost"}><Repeat2 size={19}/>{clip.reposts}</button><button type="button" onClick={()=>void shareClip(clip)}><Share2 size={19}/>Share</button></div>
    <div className={s.pagination} aria-label="Clip position">{clips.map((item,i)=><button key={item.id} type="button" aria-label={"Go to clip "+(i+1)} aria-current={activeIndex===i?"true":undefined} className={activeIndex===i?s.dotActive:s.dot} onClick={()=>feedRef.current?.scrollTo({left:i*(feedRef.current.clientWidth),behavior:"smooth"})}/>)}</div>
   </article>)}
  </section>}
  {error&&clips.length>0&&<p role="alert" className={s.error}>{error}</p>}
 </main>
}
