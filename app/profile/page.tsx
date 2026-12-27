"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, Check, Heart, MessageCircle, Repeat2, Settings, Share2, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/lib/auth";
import VoicePlayer from "@/components/voice-player";
import VoiceNote from "@/components/VoiceNote";
import BottomNav from "@/components/BottomNav";
import VerifiedBadge from "@/components/VerifiedBadge";
import { browserStorage, invalidateUserFeedCache } from "@/lib/feed-cache";

type Profile = { id: string; username: string | null; display_name: string | null; bio: string | null; avatar_url: string | null; cover_url: string | null };
type MyComment = { id: string; body: string | null; content_type: string; created_at: string; post_id: string; posts: { id: string; body: string | null; created_at: string } | null };
type Post = { id: string; content_type: string; body: string | null; media_url: string | null; category: string; status: string | null; created_at: string; voice_duration_seconds: number | null; likes: number; comments: number; reposts: number; shares: number; liked: boolean; reposted: boolean };
function formatRelativeTime(value:string){const created=new Date(value),diff=Math.max(0,Date.now()-created.getTime());const minutes=Math.floor(diff/60000);if(minutes<1)return "Just now";if(minutes<60)return minutes+"m ago";const hours=Math.floor(diff/3600000);if(hours<24)return hours+"h ago";const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);if(created.toDateString()===yesterday.toDateString())return "Yesterday";return created.toLocaleDateString("en-GB",{day:"numeric",month:"short"});}

type RepostProfilePost = { id: string; author_id: string | null; body: string | null; content_type: string; media_url: string | null; category: string; created_at: string; voice_duration_seconds: number | null; is_anonymous: boolean; anonymous_alias: string | null; anonymous_avatar_color: string | null; reposted_at: string; profiles: { display_name: string | null; username: string | null } | null };
type ClipRepostProfileItem = { id:string; user_id:string; caption:string; storage_path:string; created_at:string; reposted_at:string; display_name:string; username:string };
const PROFILE_SELECT = "id,username,display_name,bio,avatar_url,cover_url";

type OwnProfileSnapshot = { profile: Profile; stats: { posts: number; followers: number; following: number }; posts: Post[]; comments: MyComment[]; savedAt: number };
const OWN_PROFILE_SNAPSHOT_PREFIX = "gista-own-profile-snapshot:";
function readOwnProfileSnapshot(userId: string): OwnProfileSnapshot | null {
  try {
    const raw = window.localStorage.getItem(OWN_PROFILE_SNAPSHOT_PREFIX + userId);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as OwnProfileSnapshot;
    return snapshot && snapshot.profile && Array.isArray(snapshot.posts) && Array.isArray(snapshot.comments) ? snapshot : null;
  } catch { return null; }
}
function writeOwnProfileSnapshot(userId: string, snapshot: Omit<OwnProfileSnapshot, "savedAt">) {
  try { window.localStorage.setItem(OWN_PROFILE_SNAPSHOT_PREFIX + userId, JSON.stringify({ ...snapshot, savedAt: Date.now() })); } catch {}
}

const PROFILE_CACHE_PREFIX="gista-profile-cache:";
function readCachedProfile(userId:string):Profile|null{try{const raw=window.localStorage.getItem(PROFILE_CACHE_PREFIX+userId);return raw?JSON.parse(raw) as Profile:null}catch{return null}}
function writeCachedProfile(profile:Profile){try{window.localStorage.setItem(PROFILE_CACHE_PREFIX+profile.id,JSON.stringify(profile))}catch{}}

export default function ProfilePage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [edit, setEdit] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [stats, setStats] = useState({ posts: 0, followers: 0, following: 0 });
  const [posts, setPosts] = useState<Post[]>([]);
  const [comments, setComments] = useState<MyComment[]>([]);
  const [repostPosts, setRepostPosts] = useState<RepostProfilePost[]>([]);
  const [clipRepostItems,setClipRepostItems]=useState<ClipRepostProfileItem[]>([]);
  const [repostsLoading, setRepostsLoading] = useState(false);
  const [repostsLoaded, setRepostsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<"posts" | "comments" | "reposts">("posts");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadProfile() {
    setError("");
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user ?? null;
    if (!user) { router.replace("/auth"); return; }
    const cachedSnapshot = readOwnProfileSnapshot(user.id);
    if (cachedSnapshot) {
      setProfile(cachedSnapshot.profile);
      setDisplayName(cachedSnapshot.profile.display_name ?? "");
      setUsername(cachedSnapshot.profile.username ?? "");
      setBio(cachedSnapshot.profile.bio ?? "");
      setStats(cachedSnapshot.stats);
      setPosts(cachedSnapshot.posts.map((post) => ({ ...post, reposts: Number(post.reposts) || 0, reposted: Boolean(post.reposted) })));
      setComments(cachedSnapshot.comments);
      setLoading(false);
    }
    const cachedProfile = readCachedProfile(user.id);
    if (cachedProfile) { setProfile(cachedProfile); setDisplayName(cachedProfile.display_name ?? ""); setUsername(cachedProfile.username ?? ""); setBio(cachedProfile.bio ?? ""); }
    const fallbackName = user.email?.split("@")[0] ?? "Gista User";
    const [profileResult, statsResult, initialPostsResult, userCommentsResult] = await Promise.all([
      supabase.from("profiles").select(PROFILE_SELECT).eq("id", user.id).maybeSingle(),
      supabase.rpc("get_profile_stats", { target_profile_id: user.id }),
      supabase.from("posts").select("id,content_type,body,media_url,category,status,created_at,voice_duration_seconds", { count: "exact" }).eq("author_id", user.id).eq("is_anonymous", false).order("created_at", { ascending: false }).limit(30),
      supabase.from("responses").select("id,body,content_type,created_at,post_id,posts!inner(id,body,created_at)").eq("author_id", user.id).order("created_at", { ascending: false }).limit(50),
    ]);
    let postsResult = initialPostsResult;
    // Profile queries can race the first authenticated request after navigation.
    // Retry a transient empty result before treating it as a genuinely empty profile.
    if ((postsResult.data ?? []).length === 0 && !postsResult.error) {
      await new Promise((resolve) => window.setTimeout(resolve, 300));
      const retry = await supabase.from("posts").select("id,content_type,body,media_url,category,status,created_at,voice_duration_seconds", { count: "exact" }).eq("author_id", user.id).eq("is_anonymous", false).order("created_at", { ascending: false }).limit(30);
      if (!retry.error && (retry.data ?? []).length > 0) postsResult = retry;
    }
    let data = profileResult.data as Profile | null;
    if (!data && !profileResult.error) {
      const created = await supabase.from("profiles").insert({ id: user.id, display_name: fallbackName, username: null, bio: "" }).select(PROFILE_SELECT).single();
      data = created.data as Profile | null;
    }
    if (profileResult.error && !data) setError(profileResult.error.message);
    if (data) {
      writeCachedProfile(data); setProfile(data); setDisplayName(data.display_name ?? fallbackName); setUsername(data.username ?? ""); setBio(data.bio ?? "");
    }
    setComments((userCommentsResult.data ?? []) as unknown as MyComment[]);
    const rawStats = statsResult.data?.[0] as { posts?: number; gists?: number; followers?: number; following?: number } | undefined;
    const rpcPostCount = Number(rawStats?.posts ?? rawStats?.gists ?? 0);
    // Prefer the direct exact count, but do not let an RLS-filtered zero hide a
    // valid aggregate count returned by the profile stats RPC.
    const visiblePostCount = Math.max(Number(postsResult.count ?? 0), rpcPostCount, postsResult.data?.length ?? 0);
    setStats({ posts: visiblePostCount, followers: Number(rawStats?.followers ?? 0), following: Number(rawStats?.following ?? 0) });
    const rawPosts = (postsResult.data ?? []) as Array<Omit<Post, "likes" | "comments" | "reposts" | "shares" | "liked" | "reposted">>;
    const ids = rawPosts.map((post) => post.id);
    if (!ids.length) {
      setPosts([]);
      writeOwnProfileSnapshot(user.id, {
        profile: (data ?? { id: user.id, username: null, display_name: fallbackName, bio: "", avatar_url: null, cover_url: null }) as Profile,
        stats: { posts: visiblePostCount, followers: Number(rawStats?.followers ?? 0), following: Number(rawStats?.following ?? 0) },
        posts: [],
        comments: (userCommentsResult.data ?? []) as unknown as MyComment[],
      });
      setLoading(false);
      return;
    }
    setPosts(rawPosts.map((post) => ({ ...post, likes: 0, comments: 0, reposts: 0, shares: 0, liked: false, reposted: false })));
    setLoading(false);
    const [likesResult, commentsResult, repostsResult, engagementResult] = await Promise.all([
      supabase.from("likes").select("post_id,user_id").in("post_id", ids),
      supabase.from("responses").select("post_id").in("post_id", ids),
      supabase.from("reposts").select("post_id,user_id").in("post_id", ids),
      supabase.from("post_engagement_counts").select("post_id,share_count").in("post_id", ids),
    ]);
    const likeCounts = Object.fromEntries(ids.map((id) => [id, 0]));
    const commentCounts = Object.fromEntries(ids.map((id) => [id, 0]));
    const repostCounts = Object.fromEntries(ids.map((id) => [id, 0]));
    const shareCounts = Object.fromEntries(ids.map((id) => [id, 0]));
    (likesResult.data ?? []).forEach((row: { post_id: string }) => { likeCounts[row.post_id] = (likeCounts[row.post_id] ?? 0) + 1; });
    (commentsResult.data ?? []).forEach((row: { post_id: string }) => { commentCounts[row.post_id] = (commentCounts[row.post_id] ?? 0) + 1; });
    (repostsResult.data ?? []).forEach((row: { post_id: string }) => { repostCounts[row.post_id] = (repostCounts[row.post_id] ?? 0) + 1; });
    (engagementResult.data ?? []).forEach((row: { post_id: string; share_count: number | string }) => { shareCounts[row.post_id] = Number(row.share_count) || 0; });
    const liked = new Set((likesResult.data ?? []).filter((row: { user_id: string }) => row.user_id === user.id).map((row: { post_id: string }) => row.post_id));
    const reposted = new Set((repostsResult.data ?? []).filter((row: { user_id: string }) => row.user_id === user.id).map((row: { post_id: string }) => row.post_id));
    const enrichedPosts = rawPosts.map((post) => ({ ...post, likes: likeCounts[post.id] ?? 0, comments: commentCounts[post.id] ?? 0, reposts: repostCounts[post.id] ?? 0, shares: shareCounts[post.id] ?? 0, liked: liked.has(post.id), reposted: reposted.has(post.id) }));
    setPosts(enrichedPosts);
    if (data) writeOwnProfileSnapshot(user.id, {
      profile: data,
      stats: { posts: visiblePostCount, followers: Number(rawStats?.followers ?? 0), following: Number(rawStats?.following ?? 0) },
      posts: enrichedPosts,
      comments: (userCommentsResult.data ?? []) as unknown as MyComment[],
    });
  }

  async function loadReposts() {
    setRepostsLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth"); setRepostsLoading(false); return; }
    const { data: repostRows, error: repostError } = await supabase.from("reposts").select("post_id,activity_post_id,created_at").eq("user_id", user.id).order("created_at", { ascending: false });
    if (repostError) { setError(repostError.message); setRepostsLoading(false); return; }
    const activityIds = (repostRows ?? []).map((row) => row.activity_post_id).filter((value): value is string => Boolean(value));
    if (!activityIds.length) { setRepostPosts([]); setRepostsLoaded(true); setRepostsLoading(false); return; }
    const { data, error: postsError } = await supabase.from("posts").select("id,author_id,body,content_type,media_url,category,created_at,voice_duration_seconds").in("id", activityIds);
    if (postsError) { setError(postsError.message); setRepostsLoading(false); return; }
    const originalIds = [...new Set((repostRows ?? []).map((row) => row.post_id))];
    const { data: originals } = await supabase.from("posts").select("id,author_id,is_anonymous,anonymous_alias,anonymous_avatar_color").in("id", originalIds);
    const authorIds = [...new Set((originals ?? []).filter((post) => !post.is_anonymous).map((post) => post.author_id).filter((id): id is string => Boolean(id)))];
    const { data: profiles } = authorIds.length ? await supabase.from("profiles").select("id,display_name,username").in("id", authorIds) : { data: [] as Array<{ id: string; display_name: string | null; username: string | null }> };
    const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    const originalById = new Map((originals ?? []).map((post) => [post.id, post]));
    const repostByActivityId = new Map((repostRows ?? []).filter((row) => row.activity_post_id).map((row) => [row.activity_post_id!, row]));
    const activityById = new Map((data ?? []).map((post) => [post.id, post]));
    setRepostPosts(activityIds.map((activityId) => {
      const activity = activityById.get(activityId);
      const relation = repostByActivityId.get(activityId);
      const original = relation ? originalById.get(relation.post_id) : null;
      if (!activity || !original) return null;
      const originalProfile = original.is_anonymous ? null : profileById.get(original.author_id);
      return { ...activity, is_anonymous: original.is_anonymous, anonymous_alias: original.anonymous_alias, anonymous_avatar_color: original.anonymous_avatar_color, reposted_at: relation?.created_at ?? activity.created_at, profiles: originalProfile ?? null } as RepostProfilePost;
    }).filter((post): post is RepostProfilePost => Boolean(post)));
    const {data:clipReposts,error:clipRepostError}=await supabase.from("clip_reposts").select("clip_id,created_at").eq("user_id",user.id).order("created_at",{ascending:false});
    if(clipRepostError){setError(clipRepostError.message);setRepostsLoading(false);return;}
    const clipIds=(clipReposts??[]).map(row=>row.clip_id);
    if(clipIds.length){const {data:clipRows,error:clipsError}=await supabase.from("clips").select("id,user_id,caption,storage_path,created_at").in("id",clipIds);if(clipsError){setError(clipsError.message);setRepostsLoading(false);return;}const authorIds=[...new Set((clipRows??[]).map(row=>row.user_id))];const {data:clipProfiles}=authorIds.length?await supabase.from("profiles").select("id,display_name,username").in("id",authorIds):{data:[] as Array<{id:string;display_name:string|null;username:string|null}>};const profileById=new Map((clipProfiles??[]).map(item=>[item.id,item]));const repostTimeByClip=new Map((clipReposts??[]).map(item=>[item.clip_id,item.created_at]));setClipRepostItems((clipRows??[]).map(row=>{const author=profileById.get(row.user_id);return {...row,reposted_at:repostTimeByClip.get(row.id)??row.created_at,display_name:author?.display_name??author?.username??"Gista user",username:author?.username??"user"}}).sort((a,b)=>new Date(b.reposted_at).getTime()-new Date(a.reposted_at).getTime()));}else{setClipRepostItems([])}
    setRepostsLoaded(true);
    setRepostsLoading(false);
  }

  function selectProfileTab(tab: "posts" | "comments" | "reposts") {
    setActiveTab(tab);
    if (tab === "reposts" && !repostsLoaded && !repostsLoading) void loadReposts();
  }

  useEffect(() => { void loadProfile(); const requestedTab = new URLSearchParams(window.location.search).get("tab"); if (requestedTab === "reposts") selectProfileTab("reposts"); }, [supabase]);

  // Keep the logged-in user's Followers/Following totals in sync with follows made elsewhere in Gista.
  useEffect(() => {
    if (!profile?.id) return;
    const onFollowChange = (event: Event) => {
      const detail = (event as CustomEvent<{ followerId: string; followingId: string; delta: number }>).detail;
      if (!detail || !detail.delta) return;
      setStats((current) => {
        const next = {
          ...current,
          followers: detail.followingId === profile.id ? Math.max(0, current.followers + detail.delta) : current.followers,
          following: detail.followerId === profile.id ? Math.max(0, current.following + detail.delta) : current.following,
        };
        const snapshot = readOwnProfileSnapshot(profile.id);
        if (snapshot) writeOwnProfileSnapshot(profile.id, { ...snapshot, stats: next });
        return next;
      });
    };
    window.addEventListener("gista:follow-change", onFollowChange);
    return () => window.removeEventListener("gista:follow-change", onFollowChange);
  }, [profile?.id]);

  // Keep this profile current when one of the user's Posts is edited elsewhere.
  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase
      .channel("own-profile-post-updates-" + profile.id)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "posts",
        filter: "author_id=eq." + profile.id,
      }, (payload) => {
        const updated = payload.new as Pick<Post, "id" | "body" | "category" | "media_url">;
        setPosts((current) => current.map((post) => post.id === updated.id
          ? { ...post, body: updated.body, category: updated.category, media_url: updated.media_url }
          : post));
        setRepostPosts((current) => current.map((post) => post.id === updated.id
          ? { ...post, body: updated.body, category: updated.category, media_url: updated.media_url }
          : post));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, profile?.id]);

  async function uploadProfileMedia(file: File, kind: "avatar" | "cover") {
    setError(""); setMessage("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("Use a JPG, PNG, or WebP image.");
    const max = kind === "avatar" ? 5 : 8;
    if (file.size > max * 1024 * 1024) return setError(`${kind === "avatar" ? "Profile photos" : "Cover photos"} must be ${max}MB or smaller.`);
    if (kind === "avatar") setAvatarUploading(true); else setCoverUploading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth"); return; }
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const prefix = kind === "cover" ? "cover-" : "";
    const path = `${user.id}/${prefix}${crypto.randomUUID()}.${extension}`;
    const upload = await supabase.storage.from("profile-media").upload(path, file, { contentType: file.type, cacheControl: "3600" });
    if (upload.error) { setError(upload.error.message); if (kind === "avatar") setAvatarUploading(false); else setCoverUploading(false); return; }
    const publicUrl = supabase.storage.from("profile-media").getPublicUrl(path).data.publicUrl;
    const column = kind === "avatar" ? "avatar_url" : "cover_url";
    const { data: updated, error: updateError } = await supabase.from("profiles").update({ [column]: publicUrl }).eq("id", user.id).select(PROFILE_SELECT).single();
    if (updateError || !updated) { await supabase.storage.from("profile-media").remove([path]); setError(updateError?.message ?? "Profile could not be updated."); }
    else { const nextProfile = updated as Profile; writeCachedProfile(nextProfile); setProfile(nextProfile); invalidateUserFeedCache(browserStorage(), user.id); window.dispatchEvent(new CustomEvent("gista:profile-media-updated", { detail: { profile: nextProfile } })); setMessage(kind === "avatar" ? "Profile photo updated." : "Cover photo updated."); }
    if (kind === "avatar") setAvatarUploading(false); else setCoverUploading(false);
  }

  async function saveProfile() {
    setError(""); setMessage("");
    const cleanName = displayName.trim();
    const cleanUsername = username.trim().replace(/^@+/, "").toLowerCase();
    const cleanBio = bio.trim();
    if (!cleanName || cleanName.length > 60) return setError("Display name is required and must be 60 characters or fewer.");
    if (cleanUsername && !/^[a-z0-9_]{3,30}$/.test(cleanUsername)) return setError("Username must be 3–30 characters using letters, numbers, or underscores.");
    if (cleanBio.length > 160) return setError("Bio must be 160 characters or fewer.");
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); router.replace("/auth"); return; }
    const { data: updated, error: updateError } = await supabase.from("profiles").update({ display_name: cleanName, username: cleanUsername || null, bio: cleanBio }).eq("id", user.id).select(PROFILE_SELECT).single();
    if (updateError || !updated) { setError(updateError?.code === "23505" ? "That username is already taken." : updateError?.message ?? "Profile could not be saved."); setSaving(false); return; }
    writeCachedProfile(updated as Profile); setProfile(updated as Profile); setDisplayName(updated.display_name ?? ""); setUsername(updated.username ?? ""); setBio(updated.bio ?? ""); setEdit(false); setMessage("Profile updated."); setSaving(false);
  }

  async function toggleLike(post: Post) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth"); return; }
    setBusy(post.id + "l");
    const result = post.liked ? await supabase.from("likes").delete().eq("post_id", post.id).eq("user_id", user.id) : await supabase.from("likes").insert({ post_id: post.id, user_id: user.id });
    if (!result.error) setPosts((current) => current.map((item) => item.id === post.id ? { ...item, liked: !item.liked, likes: Math.max(0, item.likes + (item.liked ? -1 : 1)) } : item));
    setBusy(null);
  }

  async function toggleRepost(post: Post) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace(`/auth?returnTo=${encodeURIComponent("/profile")}`); return; }
    setBusy(post.id + "r");
    const result = post.reposted ? await supabase.rpc("undo_repost_activity", { p_post_id: post.id }) : await supabase.rpc("create_repost_activity", { p_post_id: post.id });
    if (!result.error) { if (!post.reposted) { const { data: original } = await supabase.from("posts").select("author_id,is_anonymous").eq("id",post.id).maybeSingle(); if (original?.author_id && original.author_id !== user.id && !original.is_anonymous) await supabase.from("notifications").insert({ recipient_id: original.author_id, actor_id: user.id, type: "repost", post_id: post.id }); } setPosts((current) => current.map((item) => item.id === post.id ? { ...item, reposted: !item.reposted, reposts: Math.max(0, item.reposts + (item.reposted ? -1 : 1)) } : item)); try { window.sessionStorage.setItem("gista:personal-activity-dirty","1"); } catch {} }
    setBusy(null);
  }

  async function sharePost(post: Post) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth"); return; }
    const url = window.location.origin + "/post/" + post.id;
    try { if (navigator.share) await navigator.share({ title: "Gista", text: post.body ?? "Check out this Post on Gista", url }); else await navigator.clipboard.writeText(url); const result = await supabase.from("shares").insert({ post_id: post.id, user_id: user.id }); if (!result.error) setPosts((current) => current.map((item) => item.id === post.id ? { ...item, shares: item.shares + 1 } : item)); } catch { /* cancelled */ }
  }

  const initials = (profile?.display_name ?? displayName).trim()[0]?.toUpperCase() ?? "G";
  const profileUsername = profile?.username ?? username;

  return <main className="profile-page">
    <header className="profile-header"><Link href="/" className="profile-back">‹ Home</Link><strong>Profile</strong><Link href="/settings" className="profile-settings" aria-label="Settings"><Settings size={20}/></Link></header>
    <section className="profile-wrap">
      <section className="profile-hero profile-hero-with-cover">
        <div className="profile-cover">{profile?.cover_url && <img src={profile.cover_url} alt=""/>}<label className="profile-cover-camera" aria-label="Change cover photo" title="Change cover photo" style={{width:30,height:30,minWidth:30,padding:0,gap:0,justifyContent:"center",borderRadius:"50%",right:10,bottom:10,background:"#fff",color:"#5b21b6",boxShadow:"0 2px 8px #00000020"}}><Camera size={14}/><span style={{display:"none"}}>{profile?.cover_url ? "Change cover" : "Add cover"}</span><input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={coverUploading} onChange={(event)=>{const file=event.target.files?.[0];if(file)void uploadProfileMedia(file,"cover");event.currentTarget.value="";}}/></label></div>
        <div className="profile-identity-row"><div className="profile-photo-wrap"><div className="profile-photo">{profile?.avatar_url?<img src={profile.avatar_url} alt="Profile"/>:<span>{initials}</span>}</div><label className="profile-camera" aria-label="Change profile photo"><Camera size={16}/><input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={avatarUploading} onChange={(event)=>{const file=event.target.files?.[0];if(file)void uploadProfileMedia(file,"avatar");event.currentTarget.value="";}}/></label></div><button className="profile-primary profile-edit-pill" type="button" onClick={()=>{setEdit((value)=>!value);setError("");setMessage("");}}>{edit?"Close editor":"Edit profile"}</button></div>
        <div className="profile-identity-copy"><h1 style={{ display: "block", width: "100%", maxWidth: "100%" }}><span className="profile-name-line" style={{ display: "inline-flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 5, maxWidth: "100%", verticalAlign: "middle", whiteSpace: "nowrap" }}><span className="profile-display-name" style={{ display: "inline-block", minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{profile?.display_name || displayName || "Gista User"}</span>{profile?.id && <VerifiedBadge profileId={profile.id} />}</span></h1>{profileUsername && <p className="profile-username">@{profileUsername}</p>}{profile?.bio && <p className="profile-bio">{profile.bio}</p>}</div>
        <div className="profile-stats profile-stats-two"><Link className="profile-stat-item" href={profileUsername?`/profile/${profileUsername}/followers`:"#"}><strong>{stats.followers}</strong><span>Followers</span></Link><Link className="profile-stat-item" href={profileUsername?`/profile/${profileUsername}/following`:"#"}><strong>{stats.following}</strong><span>Following</span></Link></div>
        {((loading&&!profile)||avatarUploading||coverUploading||message||error)&&<div className={error?"profile-feedback error":"profile-feedback"}>{(loading&&!profile)?"Loading profile details…":avatarUploading?"Uploading profile photo…":coverUploading?"Uploading cover photo…":message||error}</div>}
      </section>
      {edit&&<section className="profile-editor"><div className="editor-heading"><div><h2>Edit profile</h2><p>Update your name, username and bio.</p></div><UserRound size={22}/></div><label>Display name<input value={displayName} maxLength={60} onChange={(e)=>setDisplayName(e.target.value)} placeholder="Your display name" /></label><label>Username<div className="username-input"><span>@</span><input value={username} maxLength={30} onChange={(e)=>setUsername(e.target.value.replace(/\s/g,""))} placeholder="username" /></div></label><label>Bio<textarea value={bio} maxLength={160} onChange={(e)=>setBio(e.target.value)} placeholder="Tell people about yourself…" /><small>{bio.length}/160</small></label><button className="profile-save" type="button" onClick={()=>void saveProfile()} disabled={saving}><Check size={17}/> {saving?"Saving…":"Save changes"}</button></section>}
      <section className="profile-content" id="my-posts">
        <nav className="profile-tabs" aria-label="Profile sections">
          <button type="button" className={activeTab==="posts"?"active":""} aria-pressed={activeTab==="posts"} onClick={()=>selectProfileTab("posts")}>Posts</button>
          <button type="button" className={activeTab==="comments"?"active":""} aria-pressed={activeTab==="comments"} onClick={()=>selectProfileTab("comments")}>Comments</button>
          <button type="button" className={activeTab==="reposts"?"active":""} aria-pressed={activeTab==="reposts"} onClick={()=>selectProfileTab("reposts")}>Reposts</button>
        </nav>
        {activeTab==="comments" ? <div className="profile-replies">{comments.length===0?<div className="profile-empty"><h3>No Comments yet</h3><p>Your comments on other people’s Gists will appear here.</p></div>:comments.map((comment)=><article className="profile-reply" key={comment.id}><span className="profile-reply-label">You commented on a Gist</span>{comment.body&&<p>{comment.body}</p>}{comment.content_type==="voice"&&<span className="profile-reply-label">Voice comment</span>}<Link href={"/post/"+comment.post_id}>View Gist{comment.posts?.body?": "+comment.posts.body.slice(0,100):""}</Link><small>{new Date(comment.created_at).toLocaleString()}</small></article>)}</div>
        : activeTab==="reposts" ? <div className="profile-saved-posts">{repostsLoading?<div className="feed-skeleton" aria-label="Loading Reposts"><div className="skeleton-post"/><div className="skeleton-post"/></div>:repostPosts.length===0&&clipRepostItems.length===0?<div className="profile-empty"><div className="empty-g">G</div><h3>No Reposts yet</h3><p>Posts and Clips you repost will appear here.</p><Link href="/" className="profile-primary">Discover Gista</Link></div>:<>{clipRepostItems.map((clip)=><article className="profile-gist profile-saved-gist" key={"clip-"+clip.id}><div className="gist-status"><span className="dot">●</span>You reposted a Clip <span>{formatRelativeTime(clip.reposted_at)}</span></div><div className="profile-repost-author">{clip.display_name} · @{clip.username}</div><div className="profile-gist-content"><p>{clip.caption||"Reposted Clip"}</p></div><Link className="profile-saved-open" href="/clips">Open in Clips</Link></article>)}{repostPosts.map((post)=><article className="profile-gist profile-saved-gist" key={post.id}><div className="gist-status"><span className="dot">●</span>You reposted <span>{new Date(post.reposted_at).toLocaleDateString()}</span></div><div className="profile-repost-author">{post.is_anonymous ? post.anonymous_alias ?? "Anonymous" : post.profiles?.display_name ?? "Gista User"}{!post.is_anonymous && post.profiles?.username ? " · @" + post.profiles.username : ""}</div><Link className="profile-gist-content" href={"/post/"+post.id}>{post.body&&<p>{post.body}</p>}{post.content_type==="photo"&&post.media_url&&<img className="gist-media" src={post.media_url} alt="Reposted Post" loading="lazy"/>}</Link>{post.content_type==="voice"&&post.media_url&&<VoicePlayer src={post.media_url} className="voice-player feed-voice-player"/>}<Link className="profile-saved-open" href={"/post/"+post.id}>Open Post</Link></article>)}</>}</div>
        : <>{loading?<div className="feed-skeleton" aria-label="Loading Posts"><div className="skeleton-post"/><div className="skeleton-post"/></div>:posts.length===0?<div className="profile-empty"><div className="empty-g">G</div><h3>No Posts yet</h3><p>Share your first thought, story, photo, or voice Post.</p><Link href="/create" className="profile-primary">Create Post</Link></div>:<div className="feed profile-gists">{posts.map((post)=><article className="profile-gist" key={post.id}>
          <div className="post-head"><Link href="/profile" className="avatar">{profile?.avatar_url?<img src={profile.avatar_url} alt=""/>:initials}</Link><div className="identity"><Link href="/profile" style={{display:"inline-flex",flexDirection:"row",flexWrap:"nowrap",alignItems:"center",alignSelf:"flex-start",gap:4,maxWidth:"100%",textDecoration:"none",lineHeight:1.2}}><strong style={{display:"inline",minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{profile?.display_name||displayName||"Gista User"}</strong>{profile?.id && <VerifiedBadge profileId={profile.id} />}</Link><span>@{profileUsername||"user"} · {formatRelativeTime(post.created_at)}</span></div><span className="category">{post.category}</span></div>
          <div className="profile-gist-content">{post.body&&<><Link className="profile-gist-body-link" href={"/post/"+post.id}><p>{post.body.length>280&&!expandedPostIds.has(post.id)?post.body.slice(0,280).trimEnd()+"…":post.body}</p></Link>{post.body.length>280&&<button type="button" className="post-expand-toggle" aria-expanded={expandedPostIds.has(post.id)} onClick={()=>setExpandedPostIds(current=>{const next=new Set(current);if(next.has(post.id))next.delete(post.id);else next.add(post.id);return next})}>{expandedPostIds.has(post.id)?"Show less":"Show more"}</button>}</>}{post.content_type==="photo"&&post.media_url&&<Link href={"/post/"+post.id}><img className="gist-media" src={post.media_url} alt="Post" loading="lazy"/></Link>}</div>
          {post.content_type==="voice"&&post.media_url&&<div className="profile-gist-voice"><VoiceNote src={post.media_url} durationHint={post.voice_duration_seconds}/></div>}
          <div className="actions profile-gist-actions"><button type="button" className={post.liked?"liked":""} onClick={()=>void toggleLike(post)} disabled={busy===post.id+"l"} aria-label="Like Post"><Heart size={18} fill={post.liked?"currentColor":"none"}/> {post.likes}</button><Link className="feed-action-link" href={"/post/"+post.id+"?comments=1"} aria-label="Comments"><MessageCircle size={18}/> {post.comments}</Link><button type="button" onClick={()=>void sharePost(post)} aria-label="Share Post"><Share2 size={18}/> {post.shares}</button><button type="button" className={post.reposted?"reposted-action":""} onClick={()=>void toggleRepost(post)} disabled={busy===post.id+"r"} aria-label={post.reposted?"Undo repost":"Repost"}><Repeat2 size={18}/> {post.reposts}</button></div>
        </article>)}</div>}</>}
      </section>
      <button className="profile-logout" type="button" onClick={()=>void signOut()}>Log out</button>
    </section>
    <BottomNav active="profile"/>
  </main>;
}
