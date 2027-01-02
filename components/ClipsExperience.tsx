"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {Clapperboard,Plus,Search,RefreshCw,Heart,MessageCircle,Repeat2,Share2,Users,Send,Flag,EyeOff,MoreHorizontal,UserRound,Play,Pause,Volume2,VolumeX,Maximize,Rewind,FastForward,Trash2} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import s from "./ClipsExperience.module.css";

type Clip={id:string;user_id:string;storage_path:string;caption:string;created_at:string};
type ResponseRow={id:string;clip_id:string;author_id:string;body:string;created_at:string};
type ClipComment=ResponseRow&{displayName:string;username:string;avatarUrl:string|null};
type ClipParticipant={id:string;display_name:string|null;username:string|null;avatar_url:string|null};
type ClipView=Clip&{videoUrl:string;username:string;displayName:string;avatarUrl:string|null;likes:number;responses:number;reposts:number;shares:number;joined:number;liked:boolean;reposted:boolean;topResponse?:string;topResponder?:string;repostedByName?:string;repostedById?:string;joinedAvatars?:string[];feedCreatedAt?:string};
const tabs=["For You","Following","My Clips"] as const;

export default function ClipsExperience(){
 const [clips,setClips]=useState<ClipView[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [activeTab,setActiveTab]=useState<(typeof tabs)[number]>("For You");
 const [followingIds,setFollowingIds]=useState<string[]>([]);
 const [replyTo,setReplyTo]=useState<string|null>(null);
 const [replyText,setReplyText]=useState("");
 const [commentsClip,setCommentsClip]=useState<ClipView|null>(null);
 const [clipComments,setClipComments]=useState<ClipComment[]>([]);
 const [commentsLoading,setCommentsLoading]=useState(false);
 const [commentsError,setCommentsError]=useState("");
 const [joinedClip,setJoinedClip]=useState<ClipView|null>(null);
 const [joinedPeople,setJoinedPeople]=useState<ClipParticipant[]>([]);
 const [joinedLoading,setJoinedLoading]=useState(false);
 const sheetTouchStart=useRef<{x:number;y:number}|null>(null);
 const [busy,setBusy]=useState<string|null>(null);
 const [activeIndex,setActiveIndex]=useState(0);
 const [fullscreenClip,setFullscreenClip]=useState<string|null>(null);
 const [viewerId,setViewerId]=useState<string|null>(null);
 const [playback,setPlayback]=useState<Record<string,{playing:boolean,time:number,duration:number,show:boolean,muted:boolean}>>(()=>{if(typeof window==="undefined")return {};try{return JSON.parse(window.sessionStorage.getItem("gista:clips-playback")||"{}")}catch{return {}}});
 const hideTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [menuClip,setMenuClip]=useState<string|null>(null);
 const [reportClip,setReportClip]=useState<string|null>(null);
 const [reportReason,setReportReason]=useState("Inappropriate content");
 const [reportDetails,setReportDetails]=useState("");
 const feedRef=useRef<HTMLElement|null>(null);
 const videoRefs=useRef<Record<string,HTMLVideoElement|null>>({});
 const userPausedClips=useRef<Set<string>>(new Set());
 const displayedClips=clips.filter(clip=>activeTab==="My Clips"?clip.user_id===viewerId:activeTab==="Following"?followingIds.includes(clip.user_id)||followingIds.includes(clip.repostedById??""):true);
 useEffect(()=>{if(!fullscreenClip)return;const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setFullscreenClip(null)};window.addEventListener("keydown",onKey);document.body.style.overflow="hidden";return()=>{window.removeEventListener("keydown",onKey);document.body.style.overflow=""}},[fullscreenClip]);
 const playbackRef=useRef(playback);
 const activeClipIdRef=useRef<string|null>(null);
 playbackRef.current=playback;
 activeClipIdRef.current=displayedClips[activeIndex]?.id??null;
 useEffect(()=>{
  const persist=()=>{
   const snapshot:Record<string,{playing:boolean,time:number,duration:number,show:boolean,muted:boolean}>={};
   Object.entries(videoRefs.current).forEach(([id,video])=>{
    if(!video)return;
    const previous=playbackRef.current[id];
    snapshot[id]={playing:false,time:Number.isFinite(video.currentTime)?video.currentTime:(previous?.time??0),duration:Number.isFinite(video.duration)?video.duration:(previous?.duration??0),show:previous?.show??false,muted:video.muted};
   });
   setPlayback(current=>{const merged={...current,...snapshot};try{window.sessionStorage.setItem("gista:clips-playback",JSON.stringify(merged))}catch{}return merged});
  };
  const onVisibility=()=>{
   if(document.visibilityState==="hidden"){
    persist();
    Object.values(videoRefs.current).forEach(video=>{if(video&&!video.paused)video.pause()});
   }else{
    const id=activeClipIdRef.current;
    const video=id?videoRefs.current[id]:null;
    if(video&&!userPausedClips.current.has(id!)){
     const saved=playbackRef.current[id!];
     if(saved&&Math.abs(video.currentTime-saved.time)>1.25){try{video.currentTime=saved.time}catch{}}
     void video.play().catch(()=>setError("Tap play to resume this clip."));
    }
   }
  };
  document.addEventListener("visibilitychange",onVisibility);
  return()=>{persist();Object.values(videoRefs.current).forEach(video=>{if(video&&!video.paused)video.pause()});document.removeEventListener("visibilitychange",onVisibility)};
 },[]);

 const loadClips=useCallback(async()=>{
  const supabase=createClient();
  // Fetch the feed and session together; don't make the first screen wait on engagement counts.
  const [{data,error:fetchError},{data:sessionResult}]=await Promise.all([
   supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").order("created_at",{ascending:false}).limit(20),
   supabase.auth.getSession()
  ]);
  if(fetchError)throw fetchError;
  const rows=(data??[]) as Clip[];
  const viewerId=sessionResult.session?.user.id??null;
  setViewerId(viewerId);
  // Mount the first playable clip immediately; secondary account/feed queries must not block playback.
  const immediateClips:ClipView[]=rows.map(row=>({...row,videoUrl:supabase.storage.from("gista-clips").getPublicUrl(row.storage_path).data.publicUrl,username:"gista_user",displayName:"Gista user",avatarUrl:null,likes:0,responses:0,reposts:0,shares:0,joined:0,liked:false,reposted:false}));
  setClips(immediateClips);
  setLoading(false);
  const [{data:hiddenRows},{data:followRows}]=await Promise.all([
   viewerId?supabase.from("clip_hides").select("clip_id").eq("user_id",viewerId):Promise.resolve({data:[] as {clip_id:string}[]}),
   viewerId?supabase.from("follows").select("following_id").eq("follower_id",viewerId):Promise.resolve({data:[] as {following_id:string}[]})
  ]);
  const followedIds=(followRows??[]).map(row=>row.following_id);
  setFollowingIds(followedIds);
  const {data:followedReposts}=followedIds.length?await supabase.from("clip_reposts").select("clip_id,user_id,created_at").in("user_id",followedIds).order("created_at",{ascending:false}).limit(30):{data:[] as {clip_id:string;user_id:string;created_at:string}[]};
  const repostedClipIds=[...new Set((followedReposts??[]).map(row=>row.clip_id))];
  const existingIds=new Set(rows.map(row=>row.id));
  const missingIds=repostedClipIds.filter(id=>!existingIds.has(id));
  const {data:repostedClips}=missingIds.length?await supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").in("id",missingIds):{data:[] as Clip[]};
  const sourceRows=[...rows,...((repostedClips??[]) as Clip[])];
  const ids=[...new Set([...sourceRows.map(x=>x.user_id),...(followedReposts??[]).map(x=>x.user_id)])];
  const {data:profiles}=ids.length?await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id",ids):{data:[] as {id:string;username:string|null;display_name:string|null;avatar_url:string|null}[]};
  const hiddenSet=new Set((hiddenRows??[]).map(x=>x.clip_id));
  const visibleRows=sourceRows.filter(x=>!hiddenSet.has(x.id));
  const byId=new Map((profiles??[]).map(p=>[p.id,p]));
  const repostByClip=new Map<string,{userId:string;name:string;createdAt:string}>();
  for(const repost of followedReposts??[]){if(!repostByClip.has(repost.clip_id)){const p=byId.get(repost.user_id);repostByClip.set(repost.clip_id,{userId:repost.user_id,name:p?.display_name??p?.username??"Someone you follow",createdAt:repost.created_at});}}
  const baseClips:ClipView[]=visibleRows.map(c=>{
   const p=byId.get(c.user_id), repost=repostByClip.get(c.id);
   return {...c,videoUrl:supabase.storage.from("gista-clips").getPublicUrl(c.storage_path).data.publicUrl,username:p?.username??"gista_user",displayName:p?.display_name??p?.username??"Gista user",avatarUrl:p?.avatar_url??null,likes:0,responses:0,reposts:0,shares:0,joined:0,liked:false,reposted:false,repostedByName:repost?.name,repostedById:repost?.userId,feedCreatedAt:repost?.createdAt??c.created_at};
  }).sort((a,b)=>new Date(b.feedCreatedAt??b.created_at).getTime()-new Date(a.feedCreatedAt??a.created_at).getTime());
  setClips(baseClips);
  if(!visibleRows.length)return;

  // Load engagement in the background after the video cards are already visible.
  const clipIds=visibleRows.map(c=>c.id);
  void (async()=>{
   const [{data:likes},{data:responses},{data:reposts},{data:shares}]=await Promise.all([
    supabase.from("clip_likes").select("clip_id,user_id").in("clip_id",clipIds),
    supabase.from("clip_responses").select("id,clip_id,author_id,body,created_at").in("clip_id",clipIds).order("created_at",{ascending:false}),
    supabase.from("clip_reposts").select("clip_id,user_id").in("clip_id",clipIds),
    supabase.from("clip_shares").select("clip_id,user_id").in("clip_id",clipIds)
   ]);
   const responseRows=(responses??[]) as ResponseRow[];
   const participantIdsByClip=new Map<string,string[]>();
   const allParticipantIds=new Set<string>();
   for(const row of visibleRows){
    const clipLikes=(likes??[]).filter(x=>x.clip_id===row.id);
    const clipResponses=responseRows.filter(x=>x.clip_id===row.id);
    const clipReposts=(reposts??[]).filter(x=>x.clip_id===row.id);
    const ids=[...new Set([...clipLikes.map(x=>x.user_id),...clipResponses.map(x=>x.author_id),...clipReposts.map(x=>x.user_id)].filter(id=>id!==row.user_id))];
    participantIdsByClip.set(row.id,ids);ids.forEach(id=>allParticipantIds.add(id));
   }
   const profileIds=[...new Set([...responseRows.map(x=>x.author_id),...allParticipantIds])];
   const {data:responseProfiles}=profileIds.length?await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id",profileIds):{data:[] as {id:string;username:string|null;display_name:string|null;avatar_url:string|null}[]};
   const responseById=new Map((responseProfiles??[]).map(p=>[p.id,p]));
   setClips(current=>current.map(c=>{
    const clipLikes=(likes??[]).filter(x=>x.clip_id===c.id);
    const clipResponses=responseRows.filter(x=>x.clip_id===c.id);
    const clipReposts=(reposts??[]).filter(x=>x.clip_id===c.id);
    const clipShares=(shares??[]).filter(x=>x.clip_id===c.id);
    const participants=new Set([...clipLikes.map(x=>x.user_id),...clipResponses.map(x=>x.author_id),...clipReposts.map(x=>x.user_id)].filter(id=>id!==c.user_id));
    const top=clipResponses[0];
    const topProfile=top?responseById.get(top.author_id):undefined;
    return {...c,likes:clipLikes.length,responses:clipResponses.length,reposts:clipReposts.length,shares:clipShares.length,joined:participants.size,joinedAvatars:(participantIdsByClip.get(c.id)??[]).map(id=>responseById.get(id)?.avatar_url).filter((url):url is string=>Boolean(url)).slice(0,3),liked:!!viewerId&&clipLikes.some(x=>x.user_id===viewerId),reposted:!!viewerId&&clipReposts.some(x=>x.user_id===viewerId),topResponse:top?.body,topResponder:topProfile?.display_name??topProfile?.username??"Gista user"};
   }));
  })().catch(()=>setError("Some Clips activity couldn't be loaded."));
 },[]);

 useEffect(()=>{let active=true;(async()=>{try{await loadClips()}catch{if(active)setError("Clips couldn't be loaded. Try again.")}finally{if(active)setLoading(false)}})();return()=>{active=false}},[loadClips]);

 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>{
   entries.forEach(entry=>{
    if(!entry.isIntersecting){(entry.target as HTMLVideoElement).pause();}
   });
  },{threshold:[.2,.65,.9]});
  Object.values(videoRefs.current).forEach(v=>{if(v)observer.observe(v)});
  return()=>observer.disconnect();
 },[clips]);

 async function deleteClip(clip:ClipView){if(clip.user_id!==viewerId){setError("You can only delete your own clips.");return;}if(!window.confirm("Delete this clip? It will be removed from the Clips feed."))return;try{const supabase=createClient();const {error:e}=await supabase.from("clips").update({status:"removed"}).eq("id",clip.id).eq("user_id",viewerId);if(e)throw e;setMenuClip(null);await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn’t delete this clip.")}}
 async function hideClip(clip:ClipView){try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_hides").insert({clip_id:clip.id,user_id:userId});if(e)throw e;setMenuClip(null);await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't hide clip.")}}
 async function reportThisClip(clip:ClipView){try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_reports").insert({clip_id:clip.id,reporter_id:userId,reason:reportReason,details:reportDetails.trim()||null});if(e)throw e;setReportClip(null);setReportDetails("");setMenuClip(null);setError("Thanks. Your report has been sent to Gista moderation.")}catch(e){setError(e instanceof Error?e.message:"Couldn't submit report.")}}
 async function requireUser(){const supabase=createClient();const {data:{session}}=await supabase.auth.getSession();if(!session?.user)throw new Error("Sign in to engage with Clips.");return {supabase,userId:session.user.id};}
 async function toggleLike(clip:ClipView){setBusy(clip.id+"like");try{const {supabase,userId}=await requireUser();if(clip.liked)await supabase.from("clip_likes").delete().eq("clip_id",clip.id).eq("user_id",userId);else await supabase.from("clip_likes").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't update like.")}finally{setBusy(null)}}
 async function toggleRepost(clip:ClipView){setBusy(clip.id+"repost");try{const {supabase,userId}=await requireUser();if(clip.reposted)await supabase.from("clip_reposts").delete().eq("clip_id",clip.id).eq("user_id",userId);else await supabase.from("clip_reposts").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't update repost.")}finally{setBusy(null)}}
 async function submitResponse(clip:ClipView){if(!replyText.trim())return;setBusy(clip.id+"response");try{const {supabase,userId}=await requireUser();const {error:e}=await supabase.from("clip_responses").insert({clip_id:clip.id,author_id:userId,body:replyText.trim()});if(e)throw e;setReplyText("");setReplyTo(null);await loadClips()}catch(e){setError(e instanceof Error?e.message:"Couldn't send response.")}finally{setBusy(null)}}
 async function shareClip(clip:ClipView){const url=window.location.origin+"/clips";try{if(navigator.share)await navigator.share({title:"Gista Clip",text:clip.caption,url});else await navigator.clipboard.writeText(url);const {supabase,userId}=await requireUser();await supabase.from("clip_shares").insert({clip_id:clip.id,user_id:userId});await loadClips()}catch(e){if(e instanceof Error&&e.name==="AbortError")return;setError(e instanceof Error?e.message:"Couldn't share clip.")}}

 function formatTime(value:number){if(!Number.isFinite(value))return "0:00";return Math.floor(value/60)+":"+String(Math.floor(value%60)).padStart(2,"0")}
 function scheduleFullscreenControlsHide(clipId:string){if(hideTimer.current)clearTimeout(hideTimer.current);hideTimer.current=setTimeout(()=>setPlayback(p=>({...p,[clipId]:{...(p[clipId]??{playing:true,time:0,duration:0,muted:true}),show:false}})),2400);}
 function handleClipTap(clipId:string){
  if(fullscreenClip!==clipId){setFullscreenClip(clipId);setPlayback(p=>({...p,[clipId]:{...(p[clipId]??{playing:true,time:0,duration:0,muted:true}),show:true}}));scheduleFullscreenControlsHide(clipId);return;}
  const nextShow=!(playback[clipId]?.show??true);
  setPlayback(p=>({...p,[clipId]:{...(p[clipId]??{playing:true,time:0,duration:0,muted:true}),show:nextShow}}));
  if(hideTimer.current)clearTimeout(hideTimer.current);
  if(nextShow&&playback[clipId]?.playing)scheduleFullscreenControlsHide(clipId);
 }
 function toggleClipPlayback(clipId:string){
  const video=videoRefs.current[clipId];if(!video)return;
  if(video.paused){
   userPausedClips.current.delete(clipId);
   const saved=playback[clipId]?.time??video.currentTime;
   if(Number.isFinite(saved)&&saved>0&&Math.abs(video.currentTime-saved)>1.25){try{video.currentTime=Math.min(saved,Math.max(0,(video.duration||saved)-0.1))}catch{}}
   const play=()=>{void video.play().catch(()=>setError("Tap play again to resume this clip."));};
   if(video.readyState>=2)play();else{video.load();video.addEventListener("canplay",play,{once:true});}
  }else{userPausedClips.current.add(clipId);video.pause();}
  setPlayback(p=>({...p,[clipId]:{...(p[clipId]??{time:video.currentTime,duration:video.duration||0,muted:video.muted}),show:true}}));
  if(hideTimer.current)clearTimeout(hideTimer.current);
  if(!video.paused)scheduleFullscreenControlsHide(clipId);
 }
 function formatPostedAt(value:string){const date=new Date(value),diff=Math.max(0,Date.now()-date.getTime()),minutes=Math.floor(diff/60000),hours=Math.floor(diff/3600000),days=Math.floor(diff/86400000);if(minutes<1)return "Posted just now";if(minutes<60)return "Posted "+minutes+"m ago";if(hours<24)return "Posted "+hours+"h ago";if(days===1)return "Posted yesterday";if(days<7)return "Posted "+days+"d ago";return "Posted "+date.toLocaleDateString("en-GB",{day:"numeric",month:"short"})}
 async function openComments(clip:ClipView){setCommentsClip(clip);setCommentsLoading(true);setCommentsError("");setClipComments([]);try{const supabase=createClient();const {data,error:e}=await supabase.from("clip_responses").select("id,clip_id,author_id,body,created_at").eq("clip_id",clip.id).order("created_at",{ascending:true});if(e)throw e;const rows=(data??[]) as ResponseRow[];const ids=[...new Set(rows.map(row=>row.author_id))];const {data:profiles,error:pe}=ids.length?await supabase.from("profiles").select("id,display_name,username,avatar_url").in("id",ids):{data:[],error:null};if(pe)throw pe;const byId=new Map((profiles??[]).map(p=>[p.id,p]));setClipComments(rows.map(row=>{const p=byId.get(row.author_id);return {...row,displayName:p?.display_name??p?.username??"Gista user",username:p?.username??"user",avatarUrl:p?.avatar_url??null}}));}catch(e){setCommentsError(e instanceof Error?e.message:"Could not load comments.")}finally{setCommentsLoading(false)}}




 async function openJoinedPeople(clip:ClipView){
  setJoinedClip(clip);setJoinedPeople([]);setJoinedLoading(true);
  try{
   const supabase=createClient();
   const [{data:likes,error:likeError},{data:responses,error:responseError},{data:reposts,error:repostError}]=await Promise.all([
    supabase.from("clip_likes").select("user_id").eq("clip_id",clip.id),
    supabase.from("clip_responses").select("author_id").eq("clip_id",clip.id),
    supabase.from("clip_reposts").select("user_id").eq("clip_id",clip.id)
   ]);
   if(likeError||responseError||repostError)throw likeError??responseError??repostError;
   const ids=[...new Set([...(likes??[]).map(x=>x.user_id),...(responses??[]).map(x=>x.author_id),...(reposts??[]).map(x=>x.user_id)].filter(id=>id!==clip.user_id))];
   if(!ids.length){setJoinedPeople([]);return;}
   const {data:profiles,error:profileError}=await supabase.from("profiles").select("id,display_name,username,avatar_url").in("id",ids);
   if(profileError)throw profileError;
   const byId=new Map((profiles??[]).map(p=>[p.id,p as ClipParticipant]));
   setJoinedPeople(ids.map(id=>byId.get(id)).filter((p):p is ClipParticipant=>Boolean(p)));
  }catch(e){setError(e instanceof Error?e.message:"Could not load participants.");setJoinedClip(null)}
  finally{setJoinedLoading(false)}
 }
 function handleSheetTouchStart(e:React.TouchEvent<HTMLElement>){const t=e.touches[0];if(t)sheetTouchStart.current={x:t.clientX,y:t.clientY}}
 function handleSheetTouchEnd(e:React.TouchEvent<HTMLElement>){const start=sheetTouchStart.current;sheetTouchStart.current=null;const t=e.changedTouches[0];if(!start||!t)return;const dx=t.clientX-start.x,dy=t.clientY-start.y;if(dy>85&&Math.abs(dy)>Math.abs(dx)*1.25){setCommentsClip(null);setJoinedClip(null)}}

 useEffect(()=>{
  const clip=displayedClips[activeIndex];
  if(!clip)return;
  const video=videoRefs.current[clip.id];
  if(!video)return;
  if(userPausedClips.current.has(clip.id))return;
  const saved=playback[clip.id];
  if(saved&&Number.isFinite(saved.time)&&Math.abs(video.currentTime-saved.time)>1.25){
   try{video.currentTime=saved.time}catch{}
  }
  void video.play().catch(()=>setError("Tap play to start this clip."));
 },[activeIndex,activeTab,displayedClips,playback[displayedClips[activeIndex]?.id]?.time]);

 useEffect(()=>{const requestedId=new URLSearchParams(window.location.search).get("clip");if(!requestedId||!clips.length)return;const index=clips.findIndex(clip=>clip.id===requestedId);if(index<0)return;setActiveTab("For You");setActiveIndex(index);const frame=window.requestAnimationFrame(()=>feedRef.current?.scrollTo({left:index*(feedRef.current?.clientWidth??0),behavior:"auto"}));return()=>window.cancelAnimationFrame(frame)},[clips]);

 return <main className={s.page}>
  <header className={s.header}><b>Clips</b><div><Link href="/search" aria-label="Search"><Search/></Link><Link className={s.createClip} href="/clips/create"><Plus size={18}/><span>Create Clip</span></Link></div></header>
  <nav className={s.tabs} aria-label="Clips feed">{tabs.map(tab=><button key={tab} type="button" aria-pressed={activeTab===tab} className={activeTab===tab?s.tabActive:s.tab} onClick={()=>{setActiveTab(tab);setActiveIndex(0);feedRef.current?.scrollTo({left:0,behavior:"auto"});}}>{tab}</button>)}</nav>
  {loading?<section className={s.empty}><p>Loading clips…</p></section>:error&&clips.length===0?<section className={s.empty}><p>{error}</p><button onClick={()=>{setError("");setLoading(true);void loadClips().finally(()=>setLoading(false))}}><RefreshCw size={16}/> Try again</button></section>:displayedClips.length===0?<section className={s.empty}><div className={s.emptyIcon}><Clapperboard size={34}/></div><h1>{activeTab==="My Clips"?"You haven’t posted any clips yet":activeTab==="Following"?"No clips from people you follow yet":"No clips yet"}</h1><p>{activeTab==="My Clips"?"Your published clips will appear here.":activeTab==="Following"?"Clips from accounts you follow will appear here.":"Be the first to share a moment. Your clips will appear here once people start posting."}</p><Link href="/clips/create" className={s.emptyButton}><Plus size={18}/> Create your first clip</Link></section>
  :<section ref={feedRef} className={s.horizontalFeed} aria-label="Clips. Swipe left or right to browse." onScroll={e=>{const el=e.currentTarget;const next=Math.round(el.scrollLeft/el.clientWidth);if(next!==activeIndex){const current=displayedClips[activeIndex];const currentVideo=current?videoRefs.current[current.id]:null;if(currentVideo){setPlayback(p=>({...p,[current!.id]:{...(p[current!.id]??{playing:false,time:0,duration:currentVideo.duration||0,show:true,muted:currentVideo.muted}),time:currentVideo.currentTime,duration:currentVideo.duration||0,playing:false,muted:currentVideo.muted}}));if(!currentVideo.paused)currentVideo.pause();}setActiveIndex(next);}displayedClips.forEach((clip,i)=>{if(i!==next){const video=videoRefs.current[clip.id];if(video&&!video.paused)video.pause()}})}}>
   {displayedClips.map((clip,index)=><article key={clip.id} className={s.clipSlide}>
    <div className={fullscreenClip===clip.id?s.videoFrame+" "+s.videoFrameFullscreen:s.videoFrame}>
     {activeIndex===index&&<video data-clip-id={clip.id} ref={el=>{videoRefs.current[clip.id]=el}} className={s.video} src={activeIndex===index?clip.videoUrl:undefined} muted={playback[clip.id]?.muted??true} autoPlay={activeIndex===index&&!userPausedClips.current.has(clip.id)} playsInline loop preload={activeIndex===index?"auto":"none"} onCanPlay={e=>{const v=e.currentTarget;if(activeIndex===index&&!userPausedClips.current.has(clip.id)&&v.paused)void v.play().catch(()=>{});}} onLoadedMetadata={e=>{const v=e.currentTarget;const saved=playback[clip.id];if(saved&&saved.time>0){try{v.currentTime=Math.min(saved.time,Math.max(0,(v.duration||saved.time)-0.1))}catch{}}}} onLoadedData={e=>{const v=e.currentTarget;setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{playing:!v.paused,time:v.currentTime,duration:v.duration||0,show:false}),muted:v.muted}}));if(activeIndex===index&&!userPausedClips.current.has(clip.id))void v.play().catch(()=>setError("Tap play to start this clip."));}} onError={()=>setError("This clip could not be played on this device. Try another clip or refresh.")} onPlaying={e=>{const v=e.currentTarget;setError("");setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{muted:v.muted}),playing:true,time:v.currentTime,duration:v.duration||0,show:true}}));}} onPlay={e=>{setError("");const v=e.currentTarget;Object.entries(videoRefs.current).forEach(([id,other])=>{if(id!==clip.id&&other&&!other.paused)other.pause()});setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{time:0,duration:v.duration||0,muted:v.muted}),playing:true,show:true}}));if(hideTimer.current)clearTimeout(hideTimer.current);hideTimer.current=setTimeout(()=>setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{time:v.currentTime,duration:v.duration||0,muted:v.muted}),show:false}})),2400)}} onPause={e=>setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{time:0,duration:e.currentTarget.duration||0,muted:e.currentTarget.muted}),playing:false,show:true}}))} onTimeUpdate={e=>{const v=e.currentTarget;const nextSecond=Math.floor(v.currentTime);setPlayback(p=>{const current=p[clip.id];if(current&&Math.floor(current.time)===nextSecond&&current.duration===(v.duration||0))return p;return {...p,[clip.id]:{...(current??{playing:!v.paused,show:false,muted:v.muted}),time:v.currentTime,duration:v.duration||0}}})}}/>}
     {fullscreenClip!==clip.id&&<button type="button" className={s.fullscreenLaunch} aria-label="Open full screen" onClick={()=>handleClipTap(clip.id)}><Maximize size={18}/></button>}
     {fullscreenClip===clip.id&&<button type="button" className={s.fullscreenClose} aria-label="Close full screen" onClick={()=>setFullscreenClip(null)}>×</button>}
     <button type="button" className={s.moreButton} aria-label="Clip options" onClick={()=>setMenuClip(menuClip===clip.id?null:clip.id)}><MoreHorizontal size={22}/></button>
     {menuClip===clip.id&&<div className={s.clipMenu}><button type="button" onClick={()=>void hideClip(clip)}><EyeOff size={17}/> Hide this clip</button><button type="button" onClick={()=>setReportClip(clip.id)}><Flag size={17}/> Report clip</button>{clip.user_id===viewerId&&<button type="button" className={s.deleteClip} onClick={()=>void deleteClip(clip)}><Trash2 size={17}/> Delete my clip</button>}</div>}
     {fullscreenClip===clip.id&&playback[clip.id]?.show&&<div className={s.playerBar+" "+s.playerBarFullscreen} onClick={e=>e.stopPropagation()}><div className={s.playerBarCenter}><button type="button" aria-label="Rewind 10 seconds" onClick={()=>{const v=videoRefs.current[clip.id];if(v)v.currentTime=Math.max(0,v.currentTime-10)}}><Rewind size={22}/></button><button type="button" className={s.fullscreenPlay} aria-label={playback[clip.id]?.playing?"Pause clip":"Play clip"} onClick={()=>toggleClipPlayback(clip.id)}>{playback[clip.id]?.playing?<Pause size={28} fill="white"/>:<Play size={28} fill="white"/>}</button><button type="button" aria-label="Forward 10 seconds" onClick={()=>{const v=videoRefs.current[clip.id];if(v)v.currentTime=Math.min(v.duration||0,v.currentTime+10)}}><FastForward size={22}/></button></div><div className={s.playerBarUtility}><button type="button" aria-label={playback[clip.id]?.muted?"Unmute clip":"Mute clip"} onClick={()=>{const v=videoRefs.current[clip.id];if(v){v.muted=!v.muted;setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{playing:!v.paused,time:v.currentTime,duration:v.duration||0,show:true,muted:v.muted}),muted:v.muted,show:true}}))}}>{playback[clip.id]?.muted?<VolumeX size={20}/>:<Volume2 size={20}/>}</button><button type="button" aria-label="Exit full screen" onClick={()=>setFullscreenClip(null)}><Maximize size={20}/></button></div></div>}
     <div className={s.videoText}>{clip.caption&&<p>{clip.caption}</p>}</div>
     <div className={s.videoActions}>
      <button type="button" onClick={()=>void toggleLike(clip)} disabled={busy===clip.id+"like"} aria-label={clip.liked?"Unlike clip":"Like clip"}><Heart size={25} fill={clip.liked?"#a56be8":"none"}/><b>{clip.likes}</b></button>
      <button type="button" onClick={()=>void openComments(clip)} aria-label="Open responses"><MessageCircle size={25}/><b>{clip.responses}</b></button>
      <button type="button" onClick={()=>void toggleRepost(clip)} disabled={busy===clip.id+"repost"} aria-label={clip.reposted?"Undo repost":"Repost clip"}><Repeat2 size={25} color={clip.reposted?"#b985ff":"currentColor"}/><b>{clip.reposts}</b></button>
      <button type="button" onClick={()=>void shareClip(clip)} aria-label="Share clip"><Share2 size={25}/><b>{clip.shares}</b></button>
     </div>
    </div>
    {fullscreenClip!==clip.id&&<div className={s.feedTransport} aria-label="Clip playback controls" onClick={e=>e.stopPropagation()}><div className={s.feedTransportCenter}><button type="button" aria-label="Rewind 10 seconds" onClick={()=>{const v=videoRefs.current[clip.id];if(v)v.currentTime=Math.max(0,v.currentTime-10)}}><Rewind size={20}/></button><button type="button" className={s.feedTransportPlay} aria-label={playback[clip.id]?.playing?"Pause clip":"Play clip"} onClick={()=>toggleClipPlayback(clip.id)}>{playback[clip.id]?.playing?<Pause size={22} fill="currentColor"/>:<Play size={22} fill="currentColor"/>}</button><button type="button" aria-label="Forward 10 seconds" onClick={()=>{const v=videoRefs.current[clip.id];if(v)v.currentTime=Math.min(v.duration||0,v.currentTime+10)}}><FastForward size={20}/></button></div><div className={s.feedTransportUtility}><button type="button" aria-label={playback[clip.id]?.muted?"Unmute clip":"Mute clip"} onClick={()=>{const v=videoRefs.current[clip.id];if(v){v.muted=!v.muted;setPlayback(p=>({...p,[clip.id]:{...(p[clip.id]??{playing:!v.paused,time:v.currentTime,duration:v.duration||0,show:true,muted:v.muted}),muted:v.muted,show:true}}))}}>{playback[clip.id]?.muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button><button type="button" aria-label="Open full screen" onClick={()=>setFullscreenClip(clip.id)}><Maximize size={19}/></button></div></div>
    <div className={s.creatorBelow}><span className={s.avatar}>{clip.avatarUrl?<img src={clip.avatarUrl} alt="" />:clip.displayName.trim().slice(0,1).toUpperCase()}</span><div className={s.creatorIdentity}><div className={s.creatorNameLine}><strong>{clip.displayName}</strong><span>@{clip.username}</span></div><div className={s.creatorMetaLine}><span>{formatPostedAt(clip.created_at)}</span>{clip.reposted&&<span className={s.repostTag}><Repeat2 size={13}/> Reposted by you</span>}{clip.repostedByName&&<span className={s.repostTag}><Repeat2 size={13}/> Reposted by {clip.repostedByName}</span>}</div></div></div>
    {reportClip===clip.id&&<form className={s.reportForm} onSubmit={e=>{e.preventDefault();void reportThisClip(clip)}}><strong>Report this clip</strong><select value={reportReason} onChange={e=>setReportReason(e.target.value)}><option>Inappropriate content</option><option>Harassment or bullying</option><option>Hate or discrimination</option><option>Violence or dangerous acts</option><option>Spam or misleading</option><option>Copyright concern</option><option>Other</option></select><textarea value={reportDetails} onChange={e=>setReportDetails(e.target.value)} maxLength={1000} placeholder="Add details (optional)"/><div><button type="button" onClick={()=>setReportClip(null)}>Cancel</button><button type="submit">Submit report</button></div></form>}
    {replyTo===clip.id&&<form className={s.replyForm} onSubmit={e=>{e.preventDefault();void submitResponse(clip)}}><input value={replyText} onChange={e=>setReplyText(e.target.value)} maxLength={1000} placeholder="Add your response…" aria-label="Your response"/><button type="submit" disabled={!replyText.trim()||busy===clip.id+"response"}><Send size={17}/></button></form>}
    <button type="button" className={s.commentHighlight} onClick={()=>void openComments(clip)}><MessageCircle size={19}/><span className={s.commentCopy}><strong>{clip.topResponder??"Start the conversation"}</strong><span>{clip.topResponse??"Be the first to respond to this clip."}</span></span><b>{clip.responses}</b></button>
    <button type="button" className={s.joined} onClick={()=>void openJoinedPeople(clip)} aria-label={"View "+clip.joined+" people who joined the conversation"}><span className={s.joinedAvatars} aria-hidden="true">{(clip.joinedAvatars??[]).length?(clip.joinedAvatars??[]).map((url,i)=><img key={url+i} src={url} alt=""/>):<UserRound size={19}/>}</span><strong>{clip.joined} joined the conversation</strong><span>View people</span></button>
    <div className={s.metrics}><button type="button" onClick={()=>void toggleLike(clip)} disabled={busy===clip.id+"like"}><Heart size={19} fill={clip.liked?"#7022d9":"none"}/>{clip.likes}</button><button type="button" onClick={()=>void openComments(clip)}><MessageCircle size={19}/>{clip.responses}</button><button type="button" onClick={()=>void toggleRepost(clip)} disabled={busy===clip.id+"repost"}><Repeat2 size={19}/>{clip.reposts}</button><button type="button" onClick={()=>void shareClip(clip)}><Share2 size={19}/>Share</button></div>
    <div className={s.pagination} aria-label="Clip position">{displayedClips.map((item,i)=><button key={item.id} type="button" aria-label={"Go to clip "+(i+1)} aria-current={activeIndex===i?"true":undefined} className={activeIndex===i?s.dotActive:s.dot} onClick={()=>feedRef.current?.scrollTo({left:i*(feedRef.current.clientWidth),behavior:"smooth"})}/>)}</div>
   </article>)}
  </section>}
  {error&&clips.length>0&&<p role="alert" className={s.error}>{error}</p>}
  {commentsClip&&<div className={s.commentsOverlay} onClick={e=>{if(e.target===e.currentTarget)setCommentsClip(null)}}><section className={s.commentsSheet} role="dialog" aria-modal="true" aria-label="Clip comments" onTouchStart={handleSheetTouchStart} onTouchEnd={handleSheetTouchEnd}><div className={s.sheetHandle} aria-hidden="true"/><header className={s.commentsHeader}><strong>Comments <span>{clipComments.length}</span></strong><button type="button" onClick={()=>setCommentsClip(null)} aria-label="Close comments">×</button></header><div className={s.commentsList}>{commentsLoading?<p className={s.commentsState}>Loading comments…</p>:commentsError?<p className={s.commentsState}>{commentsError}</p>:clipComments.length===0?<p className={s.commentsState}>No comments yet. Be the first to respond.</p>:clipComments.map(comment=><article className={s.commentItem} key={comment.id}><span className={s.commentAvatar}>{comment.avatarUrl?<img src={comment.avatarUrl} alt=""/>:comment.displayName.slice(0,1).toUpperCase()}</span><div className={s.commentBody}><div><strong>{comment.displayName}</strong><small>@{comment.username} · {formatPostedAt(comment.created_at).replace("Posted ","")}</small></div><p>{comment.body}</p></div></article>)}</div><form className={s.commentsComposer} onSubmit={async e=>{e.preventDefault();if(!replyText.trim())return;try{const {supabase,userId}=await requireUser();const body=replyText.trim();const {error:e}=await supabase.from("clip_responses").insert({clip_id:commentsClip.id,author_id:userId,body});if(e)throw e;setReplyText("");setClipComments(current=>[...current,{id:crypto.randomUUID(),clip_id:commentsClip.id,author_id:userId,body,created_at:new Date().toISOString(),displayName:"You",username:"you",avatarUrl:null}]);setClips(current=>current.map(item=>item.id===commentsClip.id?{...item,responses:item.responses+1}:item));}catch(err){setCommentsError(err instanceof Error?err.message:"Could not post comment.")}}}><input value={replyText} onChange={e=>setReplyText(e.target.value)} maxLength={1000} placeholder="Add a comment…" aria-label="Add a comment"/><button type="submit" disabled={!replyText.trim()}><Send size={18}/></button></form></section></div>}
  {joinedClip&&<div className={s.commentsOverlay} onClick={e=>{if(e.target===e.currentTarget)setJoinedClip(null)}}><section className={s.commentsSheet} role="dialog" aria-modal="true" aria-label="People who joined" onTouchStart={handleSheetTouchStart} onTouchEnd={handleSheetTouchEnd}><div className={s.sheetHandle} aria-hidden="true"/><header className={s.commentsHeader}><strong>People who joined <span>{joinedPeople.length}</span></strong><button type="button" onClick={()=>setJoinedClip(null)} aria-label="Close people list">×</button></header><div className={s.commentsList}>{joinedLoading?<p className={s.commentsState}>Loading people…</p>:joinedPeople.length===0?<p className={s.commentsState}>No one has joined yet.</p>:joinedPeople.map(person=><Link className={s.joinedPerson} href={person.username?"/profile/"+person.username:"/profile"} key={person.id} onClick={()=>setJoinedClip(null)}><span className={s.commentAvatar}>{person.avatar_url?<img src={person.avatar_url} alt=""/>:(person.display_name??person.username??"G").slice(0,1).toUpperCase()}</span><span><strong>{person.display_name??person.username??"Gista user"}</strong><small>@{person.username??"user"}</small></span></Link>)}</div></section></div>}
 </main>
}
