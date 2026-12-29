"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Heart, MessageCircle, Plus, Repeat2, Search, Share2, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import VoicePlayer from "@/components/voice-player";
import BottomNav from "@/components/BottomNav";
import VerifiedBadge from "@/components/VerifiedBadge";
import JoinedParticipants from "@/components/JoinedParticipants";
import { LONG_AWAY_REFRESH_PENDING_KEY, LONG_AWAY_REFRESH_EVENT, LAST_HIDDEN_AT_KEY } from "@/lib/feed-session";
import { isExplicitBrowserReload } from "@/lib/feed-navigation";
import { FEED_CACHE_MAX_AGE_MS, browserStorage, clearFeedCache, feedCacheKey, readFeedCache, writeFeedCache } from "@/lib/feed-cache";

type Profile={id:string;display_name:string|null;username:string|null;avatar_url:string|null};
type FeedRow={id:string;repost_of_post_id?:string|null;original_author_label?:string|null;body:string|null;content_type:string;media_url:string|null;category:string;status:string|null;created_at:string;author_id:string|null;voice_duration_seconds:number|null;display_name:string|null;username:string|null;avatar_url:string|null;likes:number|string;responses:number|string;shares:number|string;reposts:number|string;liked:boolean;reposted:boolean;is_anonymous?:boolean;anonymous_alias?:string|null;anonymous_avatar_color?:string|null};
type Post=FeedRow&{profiles:Profile|null;likes:number;responses:number;shares:number;reposts:number;reposted:boolean;participants:Profile[];participantCount:number};
type HomeClipPreview={id:string;user_id:string;storage_path:string;caption:string;created_at:string;display_name:string;username:string;avatar_url:string|null;video_url:string};

function FeedAvatar({ profile, index }: { profile: Profile | null; index: number }) {
  const official = profile?.username === "gista_official";
  const src = official ? "/gista-logo%20.PNG" : profile?.avatar_url || null;
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [src]);
  if (src && !imageFailed) {
    return <img src={src} alt="" loading={index < 6 ? "eager" : "lazy"} fetchPriority={index < 3 ? "high" : "auto"} decoding="async" onError={() => setImageFailed(true)} style={{ width: "100%", height: "100%", objectFit: official ? "contain" : "cover", borderRadius: "50%" }} />;
  }
  const initial = profile?.display_name?.trim()?.[0]?.toLocaleUpperCase() || profile?.username?.trim()?.[0]?.toLocaleUpperCase() || "G";
  return (
    <span
      aria-hidden="true"
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "50%",
        lineHeight: 1,
        fontSize: "18px",
        fontWeight: 800,
        textAlign: "center",
        padding: 0,
        margin: 0,
        flex: "0 0 100%",
        boxSizing: "border-box",
      }}
    >
      {initial}
    </span>
  );
}

function formatRelativeTime(value:string){const created=new Date(value),diff=Math.max(0,Date.now()-created.getTime());const minutes=Math.floor(diff/60000);if(minutes<1)return "Just now";if(minutes<60)return minutes+"m ago";const hours=Math.floor(diff/3600000);if(hours<24)return hours+"h ago";const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);if(created.toDateString()===yesterday.toDateString())return "Yesterday";return created.toLocaleDateString("en-GB",{day:"numeric",month:"short"});}

async function attachJoinedParticipants(supabase: ReturnType<typeof createClient>, posts: Post[]): Promise<Post[]> {
  if (!posts.length) return posts;
  const regularPosts = posts.filter((post) => !post.is_anonymous);
  if (!regularPosts.length) return posts.map((post) => ({ ...post, participants: [], participantCount: 0 }));
  const postIds = regularPosts.map((post) => post.id);
  const creatorByPost = new Map(regularPosts.map((post) => [post.id, post.author_id]));
  const { data: responseRows, error } = await supabase
    .from("responses")
    .select("post_id,author_id,created_at")
    .in("post_id", postIds)
    .order("created_at", { ascending: true });
  if (error || !responseRows) {
    return posts.map((post) => ({ ...post, participants: [], participantCount: 0 }));
  }
  const joinedByPost = new Map<string, string[]>();
  const seenByPost = new Map<string, Set<string>>();
  for (const row of responseRows) {
    const postId = String(row.post_id);
    const authorId = String(row.author_id);
    // The post creator started the conversation; only other authors count as joined.
    if (creatorByPost.get(postId) === authorId) continue;
    let seen = seenByPost.get(postId);
    if (!seen) { seen = new Set<string>(); seenByPost.set(postId, seen); }
    if (seen.has(authorId)) continue;
    seen.add(authorId);
    const ids = joinedByPost.get(postId) ?? [];
    ids.push(authorId);
    joinedByPost.set(postId, ids);
  }
  const allIds = [...new Set([...joinedByPost.values()].flat())];
  const { data: profiles } = allIds.length
    ? await supabase.from("profiles").select("id,display_name,username,avatar_url").in("id", allIds)
    : { data: [] as Profile[] };
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile as Profile]));
  return posts.map((post) => {
    const ids = joinedByPost.get(post.id) ?? [];
    return {
      ...post,
      participantCount: ids.length,
      participants: ids.slice(0, 3).map((id) => profileById.get(id)).filter((person): person is Profile => Boolean(person)),
    };
  });
}

// Preserve the active feed snapshot across client-side route unmounts/remounts.
// Explicit refreshes bypass this snapshot; ordinary navigation never replaces it.
const inMemoryFeedSnapshots = new Map<string, Post[]>();
const PROFILE_CACHE_PREFIX="gista-profile-cache:";
const ACTIVE_FEED_USER_KEY="gista:active-feed-user";
function mergeFeedWithPostsPublishedDuringLoad(fetched:Post[], current:Post[], requestStartIds:Set<string>):Post[]{
  const fetchedIds=new Set(fetched.map(post=>post.id));
  const publishedDuringLoad=current.filter(post=>!requestStartIds.has(post.id)&&!fetchedIds.has(post.id));
  return [...publishedDuringLoad,...fetched];
}

// Remember which document has already consumed its initial hard-reload refresh.
// Next.js route navigation can remount Home while the document navigation type
// remains "reload"; without this guard each remount fetches a newly ranked feed.
let lastReloadRefreshTimeOrigin = "";
function readCachedProfile(userId:string):Profile|null{try{const raw=window.localStorage.getItem(PROFILE_CACHE_PREFIX+userId);return raw?JSON.parse(raw) as Profile:null}catch{return null}}
function writeCachedProfile(profile:Profile){try{const raw=window.localStorage.getItem(PROFILE_CACHE_PREFIX+profile.id);const existing=raw?JSON.parse(raw):{};window.localStorage.setItem(PROFILE_CACHE_PREFIX+profile.id,JSON.stringify({...existing,...profile}))}catch{}}
function purgeDeletedPostFromLocalFeeds(userId:string,postId:string){
  const storage=browserStorage();
  for(const tabName of ["Discover","Following"]){
    const snapshotKey=`${userId}:${tabName}`;
    const snapshot=inMemoryFeedSnapshots.get(snapshotKey);
    if(snapshot)inMemoryFeedSnapshots.set(snapshotKey,snapshot.filter(post=>post.id!==postId));
    for(const cacheTab of [tabName,`pending:${tabName}`]){
      const cached=readFeedCache<Post>(storage,userId,cacheTab);
      if(cached)writeFeedCache(storage,userId,cacheTab,cached.filter(post=>post.id!==postId));
    }
  }
}

export default function HomePage(){
  const supabase=useMemo(()=>createClient(),[]),router=useRouter();
  const[splashFinished,setSplashFinished]=useState(true);
  const[expandedPostIds,setExpandedPostIds]=useState<Set<string>>(()=>new Set());
  const[refreshing,setRefreshing]=useState(false);
  const[pendingNewPosts,setPendingNewPosts]=useState(0);
  const[tab,setTab]=useState("Discover"),[user,setUser]=useState<{id:string;email?:string|null}|null>(null),[authChecked,setAuthChecked]=useState(false),[profile,setProfile]=useState<Profile|null>(null),[posts,setPosts]=useState<Post[]>([]),[loading,setLoading]=useState(true),[feedError,setFeedError]=useState(""),[busy,setBusy]=useState<string|null>(null),[followedUserIds,setFollowedUserIds]=useState<Set<string>>(()=>new Set()),[followBusyIds,setFollowBusyIds]=useState<Set<string>>(()=>new Set()),[followStateReady,setFollowStateReady]=useState(false);const[clipPreviews,setClipPreviews]=useState<HomeClipPreview[]>([]);const clipPreviewVideoRef=useRef<HTMLVideoElement|null>(null);const[clipPreviewPlaying,setClipPreviewPlaying]=useState<Record<string,boolean>>({});const clipPreviewManualPaused=useRef<Set<string>>(new Set());const[clipPreviewMuted,setClipPreviewMuted]=useState(true);

  useEffect(()=>{if(!user?.id||tab!=="Discover")return;let active=true;void(async()=>{const {data:clips}=await supabase.from("clips").select("id,user_id,storage_path,caption,created_at").eq("status","published").order("created_at",{ascending:false}).limit(3);if(!active||!clips?.length){if(active)setClipPreviews([]);return;}const creatorIds=[...new Set(clips.map(clip=>clip.user_id))];const {data:creators}=await supabase.from("profiles").select("id,display_name,username,avatar_url").in("id",creatorIds);if(!active)return;const byId=new Map((creators??[]).map(creator=>[creator.id,creator]));setClipPreviews(clips.map(clip=>{const creator=byId.get(clip.user_id);return {...clip,display_name:creator?.display_name??creator?.username??"Gista creator",username:creator?.username??"gista_user",avatar_url:creator?.avatar_url??null,video_url:supabase.storage.from("gista-clips").getPublicUrl(clip.storage_path).data.publicUrl}}));})();return()=>{active=false}},[user?.id,tab,supabase]);
  useEffect(()=>{if(tab!=="Discover")return;const videos=Array.from(document.querySelectorAll<HTMLVideoElement>(".home-clip-preview video[data-preview-key]"));if(!videos.length)return;const observer=new IntersectionObserver(entries=>{for(const entry of entries){const video=entry.target as HTMLVideoElement;const key=video.dataset.previewKey;if(!key)continue;if(entry.isIntersecting&&entry.intersectionRatio>=0.6){if(!clipPreviewManualPaused.current.has(key)){void video.play().then(()=>setClipPreviewPlaying(current=>({...current,[key]:true}))).catch(()=>setClipPreviewPlaying(current=>({...current,[key]:false})));}}else{video.pause();setClipPreviewPlaying(current=>({...current,[key]:false}));}}},{threshold:[0,0.6,1]});videos.forEach(video=>observer.observe(video));return()=>{observer.disconnect();videos.forEach(video=>video.pause())}},[clipPreviews,posts,tab]);

  useEffect(()=>{
    const onDeleted=(event:Event)=>{
      const detail=(event as CustomEvent<{postId?:string}>).detail;
      if(!user?.id||!detail?.postId)return;
      purgeDeletedPostFromLocalFeeds(user.id,detail.postId);
      setPosts(current=>{const next=current.filter(post=>post.id!==detail.postId);postsRef.current=next;return next});
    };
    window.addEventListener("gista:post-deleted",onDeleted);
    return()=>window.removeEventListener("gista:post-deleted",onDeleted);
  },[user?.id]);
  // Attach only after the authenticated Home markup exists. HomePage mounts
  // before the splash/auth gates finish, so an earlier one-shot effect misses
  // the header and would never register the scroll listener.
  useEffect(()=>{
    if(!splashFinished||!authChecked||!user)return;
    const header=document.querySelector<HTMLElement>(".home-feed-chrome");
    if(!header)return;
    let previousY=Math.max(0,window.scrollY);
    let accumulated=0;
    let lastVisibility: boolean | null = null;
    const setHeaderVisible=(visible:boolean)=>{
      // Only animate the fixed chrome. Never collapse its in-flow spacer:
      // changing document height during a touch scroll can trigger Chrome's
      // scroll anchoring and feed a false reverse-direction event back here.
      if(lastVisibility===visible)return;
      lastVisibility=visible;
      header.classList.toggle("is-hidden",!visible);
    };
    setHeaderVisible(true);
    const onScroll=()=>{
      const currentY=Math.max(0,window.scrollY);
      const delta=currentY-previousY;
      previousY=currentY;
      if(currentY<=24){accumulated=0;setHeaderVisible(true);return;}
      if(Math.abs(delta)<2)return;
      accumulated+=delta;
      if(accumulated>10){setHeaderVisible(false);accumulated=0;}
      else if(accumulated< -10){setHeaderVisible(true);accumulated=0;}
    };
    window.addEventListener("scroll",onScroll,{passive:true});
    return()=>window.removeEventListener("scroll",onScroll);
  },[splashFinished,authChecked,user]);
  useEffect(()=>{
    let active=true;
    let timer:number|null=null;
    const isInstalledApp=window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & {standalone?:boolean}).standalone===true;
    if(!isInstalledApp){
      setSplashFinished(true);
      return()=>{active=false};
    }
    // Show the splash once per installed-app session, not once per document.
    // Theme changes or route transitions may cause a document reload; those are
    // not fresh app launches and must not replay the launch experience.
    const launchKey="gista:standalone-splash-shown";
    try{
      if(window.sessionStorage.getItem(launchKey)==="1"){
        setSplashFinished(true);
        return()=>{active=false};
      }
      window.sessionStorage.setItem(launchKey,"1");
    }catch{}
    setSplashFinished(false);
    timer=window.setTimeout(()=>{if(active)setSplashFinished(true)},4000);
    return()=>{active=false;if(timer)window.clearTimeout(timer)};
  },[]);
  useEffect(()=>{if(splashFinished&&authChecked&&!user)router.replace("/auth?mode=login")},[splashFinished,authChecked,user,router]);
  const initialLoadDone=useRef(false); const loadedFeedKey=useRef(""); const feedRequestId=useRef(0); const postsRef=useRef<Post[]>([]);
  const feedCacheMaxAge=FEED_CACHE_MAX_AGE_MS;
  const loadProfile=useCallback(async(u:{id:string}|null)=>{if(!u){setProfile(null);return}const cached=readCachedProfile(u.id);if(cached)setProfile(cached);const{data}=await supabase.from("profiles").select("id,display_name,username,avatar_url").eq("id",u.id).maybeSingle();if(data){const next=data as Profile;setProfile(next);writeCachedProfile(next)}},[supabase]);
  const feedAuthorKey=[...new Set(posts.map(post=>post.author_id).filter((id):id is string=>Boolean(id)&&id!==user?.id))].sort().join(",");
  useEffect(()=>{if(!user){setFollowedUserIds(new Set());setFollowStateReady(true);return;}let active=true;setFollowStateReady(false);const authorIds=feedAuthorKey?feedAuthorKey.split(","):[];if(!authorIds.length){setFollowedUserIds(new Set());setFollowStateReady(true);return;}void supabase.from("follows").select("following_id").eq("follower_id",user.id).in("following_id",authorIds).then(({data,error})=>{if(!active)return;if(error){setFollowStateReady(false);return;}setFollowedUserIds(new Set((data??[]).map(row=>row.following_id)));setFollowStateReady(true);});return()=>{active=false};},[user?.id,feedAuthorKey,supabase]);
  async function toggleFollowFromFeed(authorId:string){if(!authorId||authorId===user?.id||!followStateReady||followBusyIds.has(authorId))return;if(!user){router.push("/auth");return;}const wasFollowing=followedUserIds.has(authorId);setFollowBusyIds(current=>new Set(current).add(authorId));setFollowedUserIds(current=>{const next=new Set(current);if(wasFollowing)next.delete(authorId);else next.add(authorId);return next;});const result=wasFollowing?await supabase.from("follows").delete().eq("follower_id",user.id).eq("following_id",authorId):await supabase.from("follows").insert({follower_id:user.id,following_id:authorId});if(result.error){setFollowedUserIds(current=>{const next=new Set(current);if(wasFollowing)next.add(authorId);else next.delete(authorId);return next;});}else{window.dispatchEvent(new CustomEvent("gista:follow-change",{detail:{followerId:user.id,followingId:authorId,delta:wasFollowing?-1:1}}));}setFollowBusyIds(current=>{const next=new Set(current);next.delete(authorId);return next;});}
  const loadPosts=useCallback(async(u:{id:string}|null,force=false)=>{const requestStartIds=new Set(postsRef.current.map(post=>post.id));const requestId=++feedRequestId.current;setFeedError("");if(!u){setPosts([]);postsRef.current=[];setPendingNewPosts(0);setLoading(false);initialLoadDone.current=true;return}const snapshotKey=`${u.id}:${tab}`;const memoryPosts=inMemoryFeedSnapshots.get(snapshotKey);const shouldForceRefresh=force;if(tab!=="Following"&&!shouldForceRefresh&&memoryPosts&&memoryPosts.length>0){const normalized=memoryPosts.map(post=>({...post,reposts:Number(post.reposts)||0,reposted:Boolean(post.reposted)}));setPosts(normalized);postsRef.current=normalized;setLoading(false);initialLoadDone.current=true;loadedFeedKey.current=snapshotKey;writeFeedCache(browserStorage(),u.id,tab,normalized);void attachJoinedParticipants(supabase,normalized).then(hydrated=>{if(requestId===feedRequestId.current){const stable=mergeFeedWithPostsPublishedDuringLoad(hydrated,postsRef.current,requestStartIds);setPosts(stable);postsRef.current=stable;inMemoryFeedSnapshots.set(snapshotKey,stable);writeFeedCache(browserStorage(),u.id,tab,stable);hydrateRepostState(stable,u.id,snapshotKey,requestId)}});return;}const cachedPosts=readFeedCache<Post>(browserStorage(),u.id,tab,Date.now(),feedCacheMaxAge);if(tab!=="Following"&&cachedPosts&&cachedPosts.length>0&&!force){const normalized=cachedPosts.map(post=>({...post,reposts:Number(post.reposts)||0,reposted:Boolean(post.reposted)}));setPosts(normalized);postsRef.current=normalized;setLoading(false);initialLoadDone.current=true;loadedFeedKey.current=snapshotKey;inMemoryFeedSnapshots.set(snapshotKey,normalized);void attachJoinedParticipants(supabase,normalized).then(hydrated=>{if(requestId===feedRequestId.current){const stable=mergeFeedWithPostsPublishedDuringLoad(hydrated,postsRef.current,requestStartIds);setPosts(stable);postsRef.current=stable;inMemoryFeedSnapshots.set(snapshotKey,stable);writeFeedCache(browserStorage(),u.id,tab,stable);hydrateRepostState(stable,u.id,snapshotKey,requestId)}});return;}if(postsRef.current.length===0&&(!cachedPosts||cachedPosts.length===0)){setPosts([]);setLoading(true)}const previousFirstPostId=postsRef.current[0]?.id??(shouldForceRefresh?cachedPosts?.[0]?.id:undefined);const loadFeed=async(seed?:number)=>shouldForceRefresh?supabase.rpc("get_fast_home_feed_refresh",{p_tab:tab,p_limit:tab==="Following"?20:50,p_offset:0,p_refresh_seed:seed??(Date.now()+Math.floor(Math.random()*1_000_000_000))}):supabase.rpc("get_fast_home_feed",{p_tab:tab,p_limit:tab==="Following"?20:50,p_offset:0});let{data,error}=await loadFeed();if(error&&/jwt|token|session|issued at future/i.test(error.message)){const refresh=await supabase.auth.refreshSession();if(!refresh.error)({data,error}=await loadFeed())}if(shouldForceRefresh&&!error&&previousFirstPostId&&(data??[]).length>0&&(data??[])[0].id===previousFirstPostId){for(let attempt=0;attempt<2&&!error&&(data??[]).length>0&&(data??[])[0].id===previousFirstPostId;attempt++){const retry=await loadFeed(Date.now()+Math.floor(Math.random()*1_000_000_000)+attempt+1);if(!retry.error&&(retry.data??[]).length>0){data=retry.data;error=null}else if(retry.error){error=retry.error}}}if(requestId!==feedRequestId.current)return;if(error){setFeedError(/jwt|token|session|issued at future/i.test(error.message)?"Your session needs to be refreshed. Please try again.":error.message);setLoading(false);return}if((data??[]).length===0){const refreshed=await supabase.auth.refreshSession();if(!refreshed.error&&refreshed.data.session?.user?.id===u.id){const recovered=await loadFeed();if(!recovered.error&&(recovered.data??[]).length>0){data=recovered.data;error=null}}for(let attempt=0;attempt<2&&(data??[]).length===0;attempt++){await new Promise(resolve=>window.setTimeout(resolve,350));if(requestId!==feedRequestId.current)return;const retry=await loadFeed();if(!retry.error&&(retry.data??[]).length>0){data=retry.data;error=null;break}if(retry.error){error=retry.error;break}}if(error){setFeedError(error.message);setLoading(false);return}}let rawRows=((data??[]) as FeedRow[]);if(tab==="Following"){rawRows=rawRows.filter(row=>row.is_anonymous!==true);}if(tab==="Following"){const ownActivity=await supabase.rpc("get_my_home_activity",{p_limit:100});if(!ownActivity.error&&ownActivity.data){const ownRecent=(ownActivity.data as FeedRow[]).filter(row=>row.author_id===u.id&&!row.is_anonymous);const ownIds=ownRecent.map(row=>row.id);if(ownIds.length){const ownMeta=await supabase.from("posts").select("id,repost_of_post_id").in("id",ownIds);const repostIdByActivity=new Map((ownMeta.data??[]).map(row=>[row.id,row.repost_of_post_id]));const ownReposts=ownRecent.filter(row=>Boolean(repostIdByActivity.get(row.id))).map(row=>({...row,repost_of_post_id:repostIdByActivity.get(row.id)??null}));const seen=new Set(rawRows.map(row=>row.id));const ownById=new Set(ownReposts.map(row=>row.id));rawRows=[...ownReposts.filter(row=>!seen.has(row.id)),...rawRows.filter(row=>!ownById.has(row.id))];}}}const basePosts=rawRows.map(r=>({...r,profiles:r.is_anonymous?null:{id:r.author_id??"",display_name:r.display_name,username:r.username,avatar_url:r.avatar_url},likes:Number(r.likes)||0,responses:Number(r.responses)||0,shares:Number(r.shares)||0,reposts:Number(r.reposts)||0,reposted:Boolean(r.reposted),participants:[],participantCount:0}));const baseIds=basePosts.map(p=>p.id);if(baseIds.length){const meta=await supabase.from("posts").select("id,repost_of_post_id").in("id",baseIds).not("repost_of_post_id","is",null);const originIds=[...new Set((meta.data??[]).map(row=>row.repost_of_post_id).filter((value):value is string=>Boolean(value)))];if(originIds.length){const originals=await supabase.from("posts").select("id,author_id,is_anonymous,anonymous_alias").in("id",originIds);const originalRows=originals.data??[];const authorIds=[...new Set(originalRows.filter(row=>!row.is_anonymous).map(row=>row.author_id))];const originProfiles=authorIds.length?await supabase.from("profiles").select("id,display_name,username").in("id",authorIds):{data:[] as Array<{id:string;display_name:string|null;username:string|null}>};const profileMap=new Map((originProfiles.data??[]).map(row=>[row.id,row]));const originalMap=new Map(originalRows.map(row=>[row.id,row]));const metaMap=new Map((meta.data??[]).map(row=>[row.id,row.repost_of_post_id]));for(const item of basePosts){const originId=metaMap.get(item.id);if(!originId)continue;const origin=originalMap.get(originId);if(!origin)continue;const author=origin.is_anonymous?null:profileMap.get(origin.author_id);item.repost_of_post_id=originId;item.reposted=true;item.original_author_label=origin.is_anonymous?(origin.anonymous_alias??"Anonymous"):(author?.display_name??author?.username??"Original author");}}}// Render the feed as soon as the primary feed query returns. Participant
// avatars are secondary metadata and must not hold up the first screen.
const visiblePosts=shouldForceRefresh||tab!=="Discover"?basePosts:mergeFeedWithPostsPublishedDuringLoad(basePosts,postsRef.current,requestStartIds);setPosts(visiblePosts);postsRef.current=visiblePosts;if(shouldForceRefresh)setPendingNewPosts(0);setLoading(false);initialLoadDone.current=true;loadedFeedKey.current=`${u.id}:${tab}`;
if(visiblePosts.length>0){inMemoryFeedSnapshots.set(`${u.id}:${tab}`,visiblePosts);cacheCurrentPosts(visiblePosts,u.id);}else if(!readFeedCache<Post>(browserStorage(),u.id,tab,Date.now(),feedCacheMaxAge))cacheCurrentPosts(visiblePosts,u.id);
void attachJoinedParticipants(supabase,visiblePosts).then(nextPosts=>{if(requestId!==feedRequestId.current)return;const stable=shouldForceRefresh||tab!=="Discover"?nextPosts:mergeFeedWithPostsPublishedDuringLoad(nextPosts,postsRef.current,requestStartIds);setPosts(stable);postsRef.current=stable;if(stable.length>0){inMemoryFeedSnapshots.set(`${u.id}:${tab}`,stable);cacheCurrentPosts(stable,u.id);hydrateRepostState(stable,u.id,`${u.id}:${tab}`,requestId);}});},[supabase,tab]);
  // A successful publish hands Home the exact inserted row. Merge it into the
  // existing Discover snapshot without refetching or changing the order of older posts.
  useEffect(()=>{if(!user||loading)return;let raw:string|null=null;try{raw=window.sessionStorage.getItem("gista:pending-created-post")}catch{}if(!raw)return;try{const pending=JSON.parse(raw) as {userId?:string;post?:FeedRow};if(pending.userId!==user.id||!pending.post?.id)return;const row=pending.post;const created:Post={...row,profiles:row.is_anonymous?null:{id:row.author_id??"",display_name:row.display_name,username:row.username,avatar_url:row.avatar_url},likes:Number(row.likes)||0,responses:Number(row.responses)||0,shares:Number(row.shares)||0,reposts:0,reposted:false,participants:[],participantCount:0};if(tab==="Discover")setPosts(current=>{const next=[created,...current.filter(post=>post.id!==created.id)];postsRef.current=next;inMemoryFeedSnapshots.set(`${user.id}:Discover`,next);writeFeedCache(browserStorage(),user.id,"Discover",next);return next});window.sessionStorage.removeItem("gista:pending-created-post")}catch{try{window.sessionStorage.removeItem("gista:pending-created-post")}catch{}}},[user,tab,loading]);
  // Do not clear the feed cache on pagehide: Safari can fire pagehide during
  // navigation/BFCache transitions, which made returning from a Post fetch a new
  // ranked feed and visibly reshuffle the cards. Browser reloads are detected in
  // init() and explicitly fetch a fresh feed instead.
  useEffect(()=>{postsRef.current=posts;if(user&&initialLoadDone.current&&posts.length>0)inMemoryFeedSnapshots.set(`${user.id}:${tab}`,posts)},[posts,user,tab]);
  useEffect(()=>{let active=true;const init=async()=>{const{data}=await supabase.auth.getSession();if(!active)return;const u=data.session?.user?{id:data.session.user.id,email:data.session.user.email}:null;const storage=browserStorage();if(u){try{const deletedKey=`gista:deleted-post-ids:${u.id}`;const rawDeleted=window.sessionStorage.getItem(deletedKey);if(rawDeleted){const ids=JSON.parse(rawDeleted) as string[];for(const deletedId of ids)if(typeof deletedId==="string")purgeDeletedPostFromLocalFeeds(u.id,deletedId);window.sessionStorage.removeItem(deletedKey)}}catch{}}let storedUserId:string|null=null;try{storedUserId=window.sessionStorage.getItem(ACTIVE_FEED_USER_KEY)}catch{}const isNewLogin=Boolean(u&&storedUserId!==u.id);if(isNewLogin){clearFeedCache(storage,u!.id);inMemoryFeedSnapshots.clear();try{window.sessionStorage.setItem(ACTIVE_FEED_USER_KEY,u!.id)}catch{}}else if(!u&&storedUserId){clearFeedCache(storage);try{window.sessionStorage.removeItem(ACTIVE_FEED_USER_KEY)}catch{}}setUser(u);setAuthChecked(true);initialLoadDone.current=false;if(u)loadedFeedKey.current=`${u.id}:${tab}`;const navigationType=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming|undefined;const legacyNavigationType=(performance as Performance & {navigation?:{type?:number}}).navigation?.type;const documentTimeOrigin=String(performance.timeOrigin);let isReload=isExplicitBrowserReload(navigationType,legacyNavigationType);try{const consumed=window.sessionStorage.getItem("gista:feed-reload-time-origin");if(consumed===documentTimeOrigin||lastReloadRefreshTimeOrigin===documentTimeOrigin)isReload=false;else if(isReload){window.sessionStorage.setItem("gista:feed-reload-time-origin",documentTimeOrigin);lastReloadRefreshTimeOrigin=documentTimeOrigin}}catch{if(lastReloadRefreshTimeOrigin===documentTimeOrigin)isReload=false;else if(isReload)lastReloadRefreshTimeOrigin=documentTimeOrigin}// Feed selection changes only on an explicit browser reload. A long-away
// marker is not user intent and must never replace the feed during navigation.
try{window.sessionStorage.removeItem(LONG_AWAY_REFRESH_PENDING_KEY)}catch{}let usedPreparedFeed=false;if(u&&isReload&&tab!=="Following"){const prepared=readFeedCache<Post>(storage,u.id,`pending:${tab}`,Date.now(),120_000);if(prepared&&prepared.length>0){setPosts(prepared);postsRef.current=prepared;writeFeedCache(storage,u.id,tab,prepared);try{storage?.removeItem(feedCacheKey(u.id,`pending:${tab}`))}catch{}setLoading(false);setFeedError("");initialLoadDone.current=true;loadedFeedKey.current=`${u.id}:${tab}`;usedPreparedFeed=true}}let personalActivityDirty=false;try{personalActivityDirty=window.sessionStorage.getItem("gista:personal-activity-dirty")==="1";if(personalActivityDirty){window.sessionStorage.removeItem("gista:personal-activity-dirty");inMemoryFeedSnapshots.delete(`${u?.id}:Discover`);inMemoryFeedSnapshots.delete(`${u?.id}:Following`);}}catch{}if(!usedPreparedFeed)void loadPosts(u,isReload||isNewLogin||personalActivityDirty);void loadProfile(u)};void init();const{data:sub}=supabase.auth.onAuthStateChange((event,session)=>{if(event!=="SIGNED_IN"&&event!=="SIGNED_OUT")return;const u=session?.user?{id:session.user.id,email:session.user.email}:null;let storedUserId:string|null=null;try{storedUserId=window.sessionStorage.getItem(ACTIVE_FEED_USER_KEY)}catch{}if(event==="SIGNED_OUT"||!u){clearFeedCache(browserStorage());inMemoryFeedSnapshots.clear();try{window.sessionStorage.removeItem(ACTIVE_FEED_USER_KEY);window.sessionStorage.removeItem("gista:pending-created-post")}catch{}setPosts([]);postsRef.current=[];setPendingNewPosts(0);setLoading(true);setUser(null);setAuthChecked(true);initialLoadDone.current=false;void Promise.all([loadPosts(null),loadProfile(null)]);return}if(storedUserId===u.id){clearFeedCache(browserStorage(),u.id);inMemoryFeedSnapshots.delete(`${u.id}:Discover`);inMemoryFeedSnapshots.delete(`${u.id}:Following`);setPosts([]);postsRef.current=[];setPendingNewPosts(0);setLoading(true);setUser(u);setAuthChecked(true);initialLoadDone.current=false;void Promise.all([loadPosts(u,true),loadProfile(u)]);return}clearFeedCache(browserStorage(),u.id);inMemoryFeedSnapshots.clear();try{window.sessionStorage.setItem(ACTIVE_FEED_USER_KEY,u.id)}catch{}setPosts([]);postsRef.current=[];setPendingNewPosts(0);setLoading(true);setUser(u);setAuthChecked(true);initialLoadDone.current=false;void Promise.all([loadPosts(u,true),loadProfile(u)])});return()=>{active=false;sub.subscription.unsubscribe()}},[supabase,loadProfile]);
  useEffect(()=>{if(!user)return;const key=`${user.id}:${tab}`;if(loadedFeedKey.current===key)return;loadedFeedKey.current=key;void loadPosts(user)},[tab,user,loadPosts]);
  // Prepare the next feed off-screen while the user scrolls. This never changes
  // the visible feed; a hard browser reload can render this already-fetched selection
  // immediately instead of showing stale cards and replacing them after an RPC.
  useEffect(()=>{if(!user||posts.length===0)return;let cancelled=false;let inFlight=false;const prepare=async()=>{if(cancelled||inFlight||document.visibilityState==="hidden")return;inFlight=true;try{const storage=browserStorage();const current=postsRef.current;const currentFirstId=current[0]?.id;const fetchSeed=()=>Date.now()+Math.floor(Math.random()*1_000_000_000);let result=await supabase.rpc("get_fast_home_feed_refresh",{p_tab:tab,p_limit:tab==="Following"?20:50,p_offset:0,p_refresh_seed:fetchSeed()});for(let attempt=0;!result.error&&(result.data??[]).length>0&&currentFirstId&&(result.data??[])[0].id===currentFirstId&&attempt<2;attempt++){result=await supabase.rpc("get_fast_home_feed_refresh",{p_tab:tab,p_limit:tab==="Following"?20:50,p_offset:0,p_refresh_seed:fetchSeed()+attempt+1})}if(cancelled||result.error||!(result.data??[]).length)return;const prepared=(result.data as FeedRow[]).map(r=>({...r,profiles:{id:r.author_id,display_name:r.display_name,username:r.username,avatar_url:r.avatar_url},likes:Number(r.likes)||0,responses:Number(r.responses)||0,shares:Number(r.shares)||0,reposts:0,reposted:false}));if(currentFirstId&&prepared[0]?.id===currentFirstId)return;writeFeedCache(storage,user.id,`pending:${tab}`,prepared)}catch{}finally{inFlight=false}};const first=window.setTimeout(()=>void prepare(),1500);const interval=window.setInterval(()=>void prepare(),90_000);return()=>{cancelled=true;window.clearTimeout(first);window.clearInterval(interval)}},[user,tab,supabase,posts.length]);
  // Time away from the app is not an explicit refresh. Keep the same feed
  // snapshot until the user refreshes or starts a new login session.
  useEffect(()=>{const clearLegacyRefresh=()=>{try{window.sessionStorage.removeItem(LAST_HIDDEN_AT_KEY);window.sessionStorage.removeItem(LONG_AWAY_REFRESH_PENDING_KEY)}catch{}};document.addEventListener("visibilitychange",clearLegacyRefresh);window.addEventListener("pageshow",clearLegacyRefresh);return()=>{document.removeEventListener("visibilitychange",clearLegacyRefresh);window.removeEventListener("pageshow",clearLegacyRefresh)}},[]);
  // Returning from a hidden tab or from a Post is navigation, not a refresh.
  // Consume any legacy long-away signal without fetching a new feed. Only the
  // browser's explicit hard-reload navigation may select a new feed snapshot.
  useEffect(()=>{const clearLegacyRefresh=()=>{try{window.sessionStorage.removeItem(LONG_AWAY_REFRESH_PENDING_KEY)}catch{}};window.addEventListener(LONG_AWAY_REFRESH_EVENT,clearLegacyRefresh);return()=>window.removeEventListener(LONG_AWAY_REFRESH_EVENT,clearLegacyRefresh)},[]);
  // Keep engagement counts live, but never inject incoming feed items automatically.
  // New posts and repost activities are detected in the background and shown as
  // a manual "New posts" prompt so the reader's current feed never jumps.
  useEffect(()=>{if(!user)return;
    const updateResponseCount=(postId:string,delta:number)=>{setPosts(current=>{if(!current.some(post=>post.id===postId))return current;const next=current.map(post=>post.id===postId?{...post,responses:Math.max(0,post.responses+delta)}:post);writeFeedCache(browserStorage(),user.id,tab,next);postsRef.current=next;return next})};
    const channel=supabase.channel("gista-feed-response-counts")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"responses"},payload=>{const postId=String((payload.new as {post_id?:string}).post_id??"");if(postId)updateResponseCount(postId,1)})
      .on("postgres_changes",{event:"DELETE",schema:"public",table:"responses"},payload=>{const postId=String((payload.old as {post_id?:string}).post_id??"");if(postId)updateResponseCount(postId,-1)})
      .subscribe();

    let poll:number|null=null;
    let pollInFlight=false;
    const checkForNewFeedItems=async()=>{
      if(pollInFlight||document.visibilityState==="hidden"||loadedFeedKey.current!==`${user.id}:${tab}`)return;
      pollInFlight=true;
      try{
        const [feedResult,activityResult]=await Promise.all([
          supabase.rpc("get_fast_home_feed",{p_tab:tab,p_limit:100,p_offset:0}),
          supabase.rpc("get_my_home_activity",{p_limit:100})
        ]);
        if(feedResult.error||!feedResult.data)return;
        const rows=[...(activityResult.error?[]:(activityResult.data??[]) as FeedRow[]),...(feedResult.data??[]) as FeedRow[]].filter(row=>tab!=="Following"||row.is_anonymous!==true);
        const known=new Set(postsRef.current.map(post=>post.id));
        const ownAnonymousIds=new Set(((activityResult.error?[]:activityResult.data??[]) as FeedRow[]).filter(row=>row.is_anonymous&&row.author_id===user.id).map(row=>row.id));const unseenIds=new Set(rows.filter(row=>row?.id&&row.author_id!==user.id&&!(row.is_anonymous&&ownAnonymousIds.has(row.id))&&!known.has(row.id)).map(row=>row.id));
        setPendingNewPosts(unseenIds.size);
      }catch{
        // A missed check is harmless; the next interval checks again.
      }finally{
        pollInFlight=false;
      }
    };
    const approvalBroadcastChannel=tab==="Discover"
      ?supabase.channel("gista-anonymous-post-approvals")
        .on("broadcast",{event:"approved"},()=>void checkForNewFeedItems())
        .subscribe()
      :null;
    void checkForNewFeedItems();
    poll=window.setInterval(()=>void checkForNewFeedItems(),10000);
    return()=>{
      if(poll!==null)window.clearInterval(poll);
      if(approvalBroadcastChannel)void supabase.removeChannel(approvalBroadcastChannel);
      void supabase.removeChannel(channel);
    };
  },[user,supabase,tab]);
    useEffect(()=>{if(!user)return;const onProfileMediaUpdated=(event:Event)=>{const detail=(event as CustomEvent<{profile?:{id:string;display_name:string|null;username:string|null;avatar_url:string|null}}>).detail;const next=detail?.profile;if(!next||next.id!==user.id)return;setProfile(next);setPosts(current=>{const updated=current.map(post=>post.author_id===user.id?{...post,profiles:{id:user.id,avatar_url:next.avatar_url,display_name:next.display_name,username:next.username}}:post);postsRef.current=updated;writeFeedCache(browserStorage(),user.id,tab,updated);return updated})};window.addEventListener("gista:profile-media-updated",onProfileMediaUpdated);return()=>window.removeEventListener("gista:profile-media-updated",onProfileMediaUpdated)},[user,tab]);
  // Apply a successful post edit to the currently mounted Home feed immediately.
  // Keep React state, the in-memory snapshot, and the persisted feed cache aligned
  // so navigating away and back does not restore the old caption.
  useEffect(()=>{if(!user)return;const onPostUpdated=(event:Event)=>{const detail=(event as CustomEvent<{postId?:string;body:string|null;category:string;media_url:string|null}>).detail;if(!detail?.postId)return;setPosts(current=>{if(!current.some(post=>post.id===detail.postId))return current;const next=current.map(post=>post.id===detail.postId?{...post,body:detail.body,category:detail.category,media_url:detail.media_url}:post);postsRef.current=next;inMemoryFeedSnapshots.set(`${user.id}:${tab}`,next);writeFeedCache(browserStorage(),user.id,tab,next);return next})};window.addEventListener("gista:post-updated",onPostUpdated);return()=>window.removeEventListener("gista:post-updated",onPostUpdated)},[user,tab]);
  // Reconcile cached feed cards with the database whenever Home mounts. The Home
  // component is unmounted while a user edits a Post, so it cannot receive a
  // Realtime event that happened on the detail page.
  useEffect(()=>{if(!user||posts.length===0)return;let cancelled=false;const ids=posts.map(post=>post.id);void supabase.from("posts").select("id,body,category,media_url").in("id",ids).then(({data,error})=>{if(cancelled||error||!data?.length)return;const updates=new Map(data.map(row=>[row.id,row]));const merge=(items:Post[])=>items.map(post=>{const updated=updates.get(post.id);return updated?{...post,body:updated.body,category:updated.category,media_url:updated.media_url}:post});setPosts(current=>{const next=merge(current);postsRef.current=next;inMemoryFeedSnapshots.set(`${user.id}:${tab}`,next);writeFeedCache(browserStorage(),user.id,tab,next);return next});});return()=>{cancelled=true}},[user,posts.length,supabase,tab]);
  // Keep Home live for post edits made while it is mounted. The mount-time
  // reconciliation above covers edits made while the user was on another route.
  useEffect(()=>{if(!user)return;const channel=supabase.channel("gista-home-post-updates-"+user.id).on("postgres_changes",{event:"UPDATE",schema:"public",table:"posts"},payload=>{const updated=payload.new as {id:string;body:string|null;category:string;media_url:string|null};if(!updated?.id)return;setPosts(current=>{if(!current.some(post=>post.id===updated.id))return current;const next=current.map(post=>post.id===updated.id?{...post,body:updated.body,category:updated.category,media_url:updated.media_url}:post);postsRef.current=next;inMemoryFeedSnapshots.set(`${user.id}:${tab}`,next);writeFeedCache(browserStorage(),user.id,tab,next);return next})}).subscribe();return()=>{void supabase.removeChannel(channel)}},[user,supabase,tab]);
  function hydrateRepostState(items:Post[],userId:string,snapshotKey:string,requestId:number){const ids=items.map(post=>post.id);if(!ids.length)return;void supabase.from("reposts").select("post_id,user_id").in("post_id",ids).then(({data,error})=>{if(error||requestId!==feedRequestId.current)return;const counts=new Map<string,number>();const mine=new Set<string>();(data??[]).forEach((row:{post_id:string;user_id:string})=>{counts.set(row.post_id,(counts.get(row.post_id)??0)+1);if(row.user_id===userId)mine.add(row.post_id)});setPosts(current=>{const next=current.map(post=>({...post,reposts:counts.get(post.id)??0,reposted:mine.has(post.id)}));postsRef.current=next;inMemoryFeedSnapshots.set(snapshotKey,next);writeFeedCache(browserStorage(),userId,tab,next);return next});});}
  function cacheCurrentPosts(next:Post[],userId:string){writeFeedCache(browserStorage(),userId,tab,next)}
  async function toggleLike(p:Post){if(!user){router.push("/auth");return}if(busy===p.id+"l")return;setBusy(p.id+"l");const next=!p.liked;setPosts(x=>{const nextPosts=x.map(i=>i.id===p.id?{...i,liked:next,likes:Math.max(0,i.likes+(next?1:-1))}:i);cacheCurrentPosts(nextPosts,user.id);return nextPosts});const r=next?await supabase.from("likes").insert({post_id:p.id,user_id:user.id}):await supabase.from("likes").delete().eq("post_id",p.id).eq("user_id",user.id);if(r.error)setPosts(x=>{const nextPosts=x.map(i=>i.id===p.id?{...i,liked:p.liked,likes:p.likes}:i);cacheCurrentPosts(nextPosts,user.id);return nextPosts});setBusy(null)}
  async function toggleRepost(p:Post){if(!user){router.push(`/auth?returnTo=${encodeURIComponent(`/post/${p.id}`)}`);return}if(busy===p.id+"r")return;setBusy(p.id+"r");const next=!p.reposted;const targetPostId=p.repost_of_post_id??p.id;const result=next?await supabase.rpc("create_repost_activity",{p_post_id:targetPostId}):await supabase.rpc("undo_repost_activity",{p_post_id:targetPostId});if(result.error){setBusy(null);window.alert(result.error.message);return;}if(next){const{data:original}=await supabase.from("posts").select("author_id,is_anonymous").eq("id",targetPostId).maybeSingle();if(original?.author_id&&original.author_id!==user.id&&!original.is_anonymous){await supabase.from("notifications").insert({recipient_id:original.author_id,actor_id:user.id,type:"repost",post_id:targetPostId});}}setPosts(current=>{const updated=next?current.map(item=>item.id===p.id?{...item,reposted:true}:item):current.filter(item=>item.id!==p.id).map(item=>item.id===targetPostId?{...item,reposted:false,reposts:Math.max(0,Number(item.reposts)-1)}:item);cacheCurrentPosts(updated,user.id);postsRef.current=updated;inMemoryFeedSnapshots.set(`${user.id}:${tab}`,updated);writeFeedCache(browserStorage(),user.id,tab,updated);return updated});if(next){try{const activity=await supabase.rpc("get_my_home_activity",{p_limit:100});if(!activity.error&&activity.data){const row=(activity.data as FeedRow[]).find(item=>item.repost_of_post_id===targetPostId);if(row){const created:Post={...row,profiles:row.is_anonymous?null:{id:row.author_id??user.id,display_name:row.display_name,username:row.username,avatar_url:row.avatar_url},likes:Number(row.likes)||0,responses:Number(row.responses)||0,shares:Number(row.shares)||0,reposts:Number(row.reposts)||0,reposted:false,participants:[],participantCount:0,original_author_label:p.original_author_label??(p.is_anonymous?"Anonymous":p.profiles?.display_name??p.profiles?.username??"Original author")};if(tab==="Following"){setPosts(current=>{const updated=[created,...current.filter(item=>item.id!==created.id)];postsRef.current=updated;inMemoryFeedSnapshots.set(`${user.id}:Following`,updated);writeFeedCache(browserStorage(),user.id,"Following",updated);return updated})}else{const followingSnapshot=inMemoryFeedSnapshots.get(`${user.id}:Following`);if(followingSnapshot){const nextFollowing=[created,...followingSnapshot.filter(item=>item.id!==created.id)];inMemoryFeedSnapshots.set(`${user.id}:Following`,nextFollowing);writeFeedCache(browserStorage(),user.id,"Following",nextFollowing)}}}}}catch{}}try{window.sessionStorage.setItem("gista:personal-activity-dirty","1")}catch{}setBusy(null)}

  async function sharePost(p:Post){if(!user){router.push("/auth");return}const url=location.origin+"/post/"+p.id;try{if(navigator.share)await navigator.share({title:"Gista",text:p.body??"Check out this Post on Gista",url});else await navigator.clipboard.writeText(url);const r=await supabase.from("shares").insert({post_id:p.id,user_id:user.id});if(!r.error)setPosts(x=>{const nextPosts=x.map(i=>i.id===p.id?{...i,shares:i.shares+1}:i);cacheCurrentPosts(nextPosts,user.id);return nextPosts})}catch{}}
  const feedTouchStart=useRef<{x:number;y:number}|null>(null);
  function onFeedTouchStart(event:React.TouchEvent<HTMLElement>){
    const touch=event.touches[0];
    if(!touch)return;
    feedTouchStart.current={x:touch.clientX,y:touch.clientY};
  }
  function onFeedTouchEnd(event:React.TouchEvent<HTMLElement>){
    const start=feedTouchStart.current;
    feedTouchStart.current=null;
    const touch=event.changedTouches[0];
    if(!start||!touch)return;
    const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
    if(Math.abs(dy)>Math.abs(dx)*1.25&&dy>85&&window.scrollY<=8&&user&&!refreshing){
      setRefreshing(true);
      void loadPosts(user,true).finally(()=>setRefreshing(false));
      return;
    }
    if(Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*1.25)return;
    if(dx<0&&tab==="Discover")switchFeedTab("Following");
    else if(dx>0&&tab==="Following")switchFeedTab("Discover");
  }
  function switchFeedTab(nextTab:string){
    if(nextTab===tab)return;
    setPosts([]);postsRef.current=[];setLoading(true);setFeedError("");loadedFeedKey.current="";setTab(nextTab);
  }
  const displayName=profile?.display_name?.trim()||profile?.username||"Gista User";
  if (!splashFinished) return <main className="gista-splash" aria-label="Gista"><img className="gista-splash-logo" src="/gista-logo%20.PNG" alt="Gista" width="256" height="256" /></main>;
  if (!authChecked || !user) return null;

  return <main className="app-shell home-app-shell">
    <div className="home-feed-chrome">
      <header className="topbar"><div className="brand"><img className="brand-logo" src="/gista-logo%20.PNG" alt="" width="34" height="34" /><span>Gista</span></div><div style={{display:"flex",gap:10}}><Link className="icon-btn" aria-label="Search" href="/search"><Search size={20}/></Link><Link className="icon-btn" aria-label="Notifications" href="/notifications"><Bell size={20}/></Link></div></header>
      <div className="feed-tabs" role="tablist" aria-label="Choose feed">{["Discover","Following"].map(x=><button key={x} type="button" role="tab" aria-selected={tab===x} className={tab===x?"tab active":"tab"} onClick={()=>switchFeedTab(x)}>{x}</button>)}</div>
    </div>
    <div className="home-feed-chrome-spacer" aria-hidden="true" />
    <section className="content" onTouchStart={onFeedTouchStart} onTouchEnd={onFeedTouchEnd}>
      {refreshing&&<div className="feed-refresh-indicator" role="status">Refreshing Gista…</div>}
      {pendingNewPosts>0&&<button type="button" className="new-posts-indicator" onClick={()=>{setRefreshing(true);void loadPosts(user,true).finally(()=>setRefreshing(false));}}>New posts · Tap to refresh</button>}
      <div className="composer"><Link href="/profile" className="avatar">{profile?.username==="gista_official"?<img src="/gista-logo%20.PNG" alt="Gista" style={{width:"100%",height:"100%",objectFit:"contain"}}/>:profile?.avatar_url?<img src={profile.avatar_url} alt="" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:"50%"}}/>:displayName[0]?.toUpperCase()||"G"}</Link><Link className="composer-input" href="/create">What&apos;s on your mind?</Link><Link className="create-btn" aria-label="Create Post" href="/create"><Plus size={19}/></Link></div>
      <div className="feed">
        {loading&&posts.length===0?<div className="feed-skeleton"><div className="skeleton-post"/><div className="skeleton-post"/></div>:feedError&&posts.length===0?<div className="empty-state"><h3>We couldn&apos;t load the Posts</h3><p>{feedError}</p><button className="primary small" onClick={()=>void loadPosts(user)}>Try again</button></div>:posts.length===0?<div className="empty-state"><h3>No Posts yet</h3><p>{tab==="Following"?"Follow people to see their Posts here.":"Be the first person to create a Post."}</p></div>:posts.map((p,i)=><Fragment key={p.id}><article className={`profile-gist${p.is_anonymous ? " anonymous-post" : ""}`}>
          {p.repost_of_post_id&&<div style={{display:"flex",alignItems:"center",gap:6,fontSize:12,color:"#a56be8",padding:"0 16px 8px"}}><Repeat2 size={14}/> {p.author_id===user?.id?"You reposted":"Reposted by "+(p.profiles?.display_name??"a user")} · Originally by {p.original_author_label??"original author"}</div>}<div className="post-head">{p.is_anonymous?<><div className="feed-avatar-wrap"><span className="avatar anonymous-feed-avatar" role="img" aria-label="Anonymous account" style={{background:p.anonymous_avatar_color||"#7B2FFF",color:"#fff",display:"grid",placeItems:"center"}}><span aria-hidden="true" style={{fontSize:23,lineHeight:1}}>👻</span></span></div><div className="identity"><strong className="anonymous-name">{p.anonymous_alias||"Anonymous"}</strong><span>Anonymous · {formatRelativeTime(p.created_at)}</span></div></>:<><div className="feed-avatar-wrap"><Link href={p.profiles?.username?"/profile/"+p.profiles.username:"/profile"} className="avatar"><FeedAvatar profile={p.profiles} index={i}/></Link>{p.author_id&&user?.id!==p.author_id&&followStateReady&&!followedUserIds.has(p.author_id)&&<button type="button" className="feed-avatar-follow" aria-label={`Follow ${p.profiles?.display_name??"user"}`} title="Follow" disabled={followBusyIds.has(p.author_id)} onClick={event=>{event.preventDefault();event.stopPropagation();void toggleFollowFromFeed(p.author_id!);}}><Plus size={14} strokeWidth={3}/></button>}</div><div className="identity"><Link href={p.profiles?.username?"/profile/"+p.profiles.username:"/profile"} style={{display:"inline-flex",flexDirection:"row",flexWrap:"nowrap",alignItems:"center",alignSelf:"flex-start",gap:4,maxWidth:"100%",textDecoration:"none",lineHeight:1.2}}><strong style={{display:"inline",minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.profiles?.display_name??"Gista User"}</strong><VerifiedBadge profileId={p.author_id||""}/></Link><span>@{p.profiles?.username??"user"} · {formatRelativeTime(p.created_at)}</span></div></>}<span className="category">{p.category}</span></div>
          <div className="profile-gist-content">
            {p.body&&<>
              <Link className="profile-gist-body-link" href={"/post/"+p.id}>
                <p>{p.body.length>280&&!expandedPostIds.has(p.id)?p.body.slice(0,280).trimEnd()+"…":p.body}</p>
              </Link>
              {p.body.length>280&&<button type="button" className="post-expand-toggle" aria-expanded={expandedPostIds.has(p.id)} onClick={()=>setExpandedPostIds(current=>{const next=new Set(current);if(next.has(p.id))next.delete(p.id);else next.add(p.id);return next})}>{expandedPostIds.has(p.id)?"Show less":"Show more"}</button>}
            </>}
            {p.content_type==="photo"&&p.media_url&&<Link href={"/post/"+p.id}><img className="gist-media" src={p.media_url} alt="Post" loading={i===0?"eager":"lazy"}/></Link>}
          </div>
          {p.content_type==="voice"&&p.media_url&&<div className="profile-gist-voice"><VoicePlayer src={p.media_url}/></div>}
          {p.participantCount>0&&<JoinedParticipants postId={p.id} participantCount={p.participantCount} previewParticipants={p.participants}/>}
          <div className="actions profile-gist-actions"><button type="button" className={p.liked?"liked":""} onClick={()=>void toggleLike(p)} disabled={busy===p.id+"l"} aria-label="Like Post"><Heart size={18} fill={p.liked?"currentColor":"none"}/> {p.likes}</button><Link className="feed-action-link" href={"/post/"+p.id+"?comments=1"} aria-label="Comments"><MessageCircle size={18}/> {p.responses}</Link><button type="button" onClick={()=>void sharePost(p)} aria-label="Share Post"><Share2 size={18}/> {p.shares}</button><button type="button" className={p.reposted?"reposted-action":""} onClick={()=>void toggleRepost(p)} disabled={busy===p.id+"r"} aria-label={p.reposted?"Undo repost":"Repost"} title={p.reposted?"Undo repost":"Repost"}><Repeat2 size={18}/> {p.reposts}</button></div>
        </article>{(i===0||((i+1)%8===0))&&tab==="Discover"&&(()=>{const previewIndex=i===0?0:Math.floor((i+1)/8);const preview=clipPreviews[previewIndex];if(!preview)return null;return <article className="home-clip-preview" key={"clip-preview-"+preview.id+"-"+i}><div className="home-clip-preview-head"><span className="home-clip-preview-avatar">{preview.avatar_url?<img src={preview.avatar_url} alt=""/>:(preview.display_name[0]??"G")}</span><span className="home-clip-preview-creator"><strong>{preview.display_name}</strong><small>@{preview.username} · Clip</small></span><span className="home-clip-preview-duration">CLIP</span></div><div className="home-clip-preview-media"><video data-preview-key={preview.id+"-"+i} src={preview.video_url} muted={clipPreviewMuted} playsInline loop preload="metadata" onPlay={()=>setClipPreviewPlaying(current=>({...current,[preview.id+"-"+i]:true}))} onPause={()=>setClipPreviewPlaying(current=>({...current,[preview.id+"-"+i]:false}))} onTimeUpdate={event=>{const video=event.currentTarget;if(video.currentTime>=7){video.pause();video.currentTime=0;}}} aria-label={"Short preview of "+(preview.caption||"Gista Clip")}/><button type="button" className="home-clip-preview-play" aria-label={clipPreviewPlaying[preview.id+"-"+i]?"Pause Clip preview":"Play Clip preview"} title={clipPreviewPlaying[preview.id+"-"+i]?"Pause preview":"Play preview"} onClick={event=>{const video=event.currentTarget.parentElement?.querySelector("video");if(!video)return;const key=preview.id+"-"+i;if(video.paused){clipPreviewManualPaused.current.delete(key);void video.play().catch(()=>setClipPreviewPlaying(current=>({...current,[key]:false})));}else{clipPreviewManualPaused.current.add(key);video.pause();}}}>{clipPreviewPlaying[preview.id+"-"+i]?"Ⅱ":"▶"}</button><div className="home-clip-preview-caption">{preview.caption||"Watch this Clip on Gista"}</div><button type="button" className="home-clip-sound" aria-label={clipPreviewMuted?"Turn preview sound on":"Mute preview"} title={clipPreviewMuted?"Turn sound on":"Mute sound"} onClick={event=>{const nextMuted=!clipPreviewMuted;setClipPreviewMuted(nextMuted);event.currentTarget.parentElement?.querySelector("video")?.setAttribute("data-sound-state",nextMuted?"muted":"sound");const video=event.currentTarget.parentElement?.querySelector("video");if(video)video.muted=nextMuted;}}>{clipPreviewMuted?<VolumeX size={18}/>:<Volume2 size={18}/>}</button><Link href={"/clips?clip="+encodeURIComponent(preview.id)} className="home-clip-watch-more">Watch more <span aria-hidden="true">→</span></Link></div></article>})()}</Fragment>)}
      </div>
    </section>
    <BottomNav active="home"/>
  </main>
}
