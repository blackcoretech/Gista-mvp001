"use client";

import { useEffect, useMemo, useState } from "react";
import { Heart, MessageCircle, Repeat2, Share2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import VoiceNote from "@/components/VoiceNote";
import VerifiedBadge from "@/components/VerifiedBadge";

type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_private: boolean;
};

function formatRelativeTime(value:string){const created=new Date(value),diff=Math.max(0,Date.now()-created.getTime());const minutes=Math.floor(diff/60000);if(minutes<1)return "Just now";if(minutes<60)return minutes+"m ago";const hours=Math.floor(diff/3600000);if(hours<24)return hours+"h ago";const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);if(created.toDateString()===yesterday.toDateString())return "Yesterday";return created.toLocaleDateString("en-GB",{day:"numeric",month:"short"});}


type PublicPost = {
  id: string;
  body: string | null;
  content_type: string;
  media_url: string | null;
  category: string;
  status: string | null;
  created_at: string;
  voice_duration_seconds: number | null;
  likes: number;
  responses: number;
  reposts: number;
  shares: number;
  liked: boolean;
  reposted: boolean;
};

export default function PublicProfile() {
  const { username } = useParams<{ username: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [me, setMe] = useState<{ id: string } | null>(null);
  const [following, setFollowing] = useState(false);
  const [counts, setCounts] = useState({ posts: 0, likes: 0, followers: 0, following: 0 });
  const [posts, setPosts] = useState<PublicPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [privateMessage, setPrivateMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    setMe(user ? { id: user.id } : null);
    const { data, error } = await supabase.from("profiles").select("id,username,display_name,bio,avatar_url,cover_url,is_private,following_private").eq("username", username).single();
    if (error || !data) { setProfile(null); setLoading(false); return; }
    if (user?.id === data.id) { router.replace("/profile"); return; }
    const [followState, statsResult, initialPostsResult, totalLikesResult] = await Promise.all([
      user ? supabase.from("follows").select("follower_id").eq("follower_id", user.id).eq("following_id", data.id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.rpc("get_profile_stats", { target_profile_id: data.id }),
      supabase.from("posts").select("id,body,content_type,media_url,category,status,created_at,voice_duration_seconds", { count: "exact" }).eq("author_id", data.id).eq("is_anonymous", false).order("created_at", { ascending: false }).limit(30),
      supabase.from("likes").select("post_id, posts!inner(author_id)", { count: "exact", head: true }).eq("posts.author_id", data.id),
    ]);
    let postsResult = initialPostsResult;
    // Avoid declaring a profile empty on a transient first response after navigation.
    if ((postsResult.data ?? []).length === 0 && !postsResult.error) {
      await new Promise((resolve) => window.setTimeout(resolve, 300));
      const retry = await supabase.from("posts").select("id,body,content_type,media_url,category,status,created_at,voice_duration_seconds", { count: "exact" }).eq("author_id", data.id).eq("is_anonymous", false).order("created_at", { ascending: false }).limit(30);
      if (!retry.error && (retry.data ?? []).length > 0) postsResult = retry;
    }
    const profileStats = statsResult.data?.[0] as { gists?: number; posts?: number; followers?: number; following?: number } | undefined;
    const isFollowing = !!followState.data;
    setProfile(data as Profile); setFollowing(isFollowing);
    const rpcPostCount = Number(profileStats?.posts ?? profileStats?.gists ?? 0);
    // Use the strongest available count so an RLS-filtered zero from the posts
    // list cannot mask the aggregate count for a public profile.
    const visiblePostCount = Math.max(Number(postsResult.count ?? 0), rpcPostCount, postsResult.data?.length ?? 0);
    setCounts({ posts: visiblePostCount, likes: totalLikesResult.count ?? 0, followers: Number(profileStats?.followers ?? 0), following: Number(profileStats?.following ?? 0) });
    if (data.is_private && user?.id !== data.id && !isFollowing) { setPosts([]); setPrivateMessage("This account is private. Follow this account to see its Posts."); setLoading(false); return; }
    const ownPosts = (postsResult.data ?? []) as Array<Omit<PublicPost, "likes" | "responses" | "reposts" | "shares" | "liked" | "reposted">>;
    const postIds = ownPosts.map((post) => post.id);
    if (!postIds.length) { setPosts([]); setPrivateMessage(""); setLoading(false); return; }
    setPosts(ownPosts.map((post) => ({ ...post, likes: 0, responses: 0, reposts: 0, shares: 0, liked: false, reposted: false })));
    setPrivateMessage("");
    setLoading(false);
    const [likesResult, responsesResult, repostsResult, engagementResult] = await Promise.all([
      supabase.from("likes").select("post_id,user_id").in("post_id", postIds),
      supabase.from("responses").select("post_id").in("post_id", postIds),
      supabase.from("reposts").select("post_id,user_id").in("post_id", postIds),
      supabase.from("post_engagement_counts").select("post_id,share_count").in("post_id", postIds),
    ]);
    const likeCounts = Object.fromEntries(postIds.map((postId) => [postId, 0]));
    const responseCounts = Object.fromEntries(postIds.map((postId) => [postId, 0]));
    (likesResult.data ?? []).forEach((row: { post_id: string }) => { likeCounts[row.post_id] = (likeCounts[row.post_id] ?? 0) + 1; });
    (responsesResult.data ?? []).forEach((row: { post_id: string }) => { responseCounts[row.post_id] = (responseCounts[row.post_id] ?? 0) + 1; });
    const liked = new Set((likesResult.data ?? []).filter((row: { user_id: string }) => row.user_id === user?.id).map((row: { post_id: string }) => row.post_id));
    const repostCounts = Object.fromEntries(postIds.map((postId) => [postId, 0]));
    const shareCounts = Object.fromEntries(postIds.map((postId) => [postId, 0]));
    (engagementResult.data ?? []).forEach((row: { post_id: string; share_count: number | string }) => { shareCounts[row.post_id] = Number(row.share_count) || 0; });
    (repostsResult.data ?? []).forEach((row: { post_id: string }) => { repostCounts[row.post_id] = (repostCounts[row.post_id] ?? 0) + 1; });
    const reposted = new Set((repostsResult.data ?? []).filter((row: { user_id: string }) => row.user_id === user?.id).map((row: { post_id: string }) => row.post_id));
    setPrivateMessage("");
    setPosts(ownPosts.map((post) => {
      const likes = likeCounts[post.id] ?? 0; const responses = responseCounts[post.id] ?? 0; const shares = shareCounts[post.id] ?? 0;
      const status = post.status ?? (likes > 0 || responses > 0 || shares > 0 ? "growing" : null);
      return { ...post, status, likes, responses, reposts: repostCounts[post.id] ?? 0, shares, liked: liked.has(post.id), reposted: reposted.has(post.id) };
    }));
    setLoading(false);
  }

  useEffect(() => { void load(); }, [supabase, username]);

  // Reflect follow/unfollow changes made from the Home feed or another profile surface.
  useEffect(() => {
    if (!profile?.id) return;
    const onFollowChange = (event: Event) => {
      const detail = (event as CustomEvent<{ followerId: string; followingId: string; delta: number }>).detail;
      if (!detail || !detail.delta) return;
      if (detail.followingId === profile.id) {
        setCounts((current) => ({ ...current, followers: Math.max(0, current.followers + detail.delta) }));
        if (detail.followerId === me?.id) setFollowing(detail.delta > 0);
      }
      if (detail.followerId === profile.id) {
        setCounts((current) => ({ ...current, following: Math.max(0, current.following + detail.delta) }));
      }
    };
    window.addEventListener("gista:follow-change", onFollowChange);
    return () => window.removeEventListener("gista:follow-change", onFollowChange);
  }, [profile?.id, me?.id]);

  async function toggleFollow() {
    if (!me) { router.push("/auth"); return; }
    if (!profile || me.id === profile.id) return;
    if (following) {
      const { error } = await supabase.from("follows").delete().eq("follower_id", me.id).eq("following_id", profile.id);
      if (!error) { setFollowing(false); setCounts((current) => ({ ...current, followers: Math.max(0, current.followers - 1) })); window.dispatchEvent(new CustomEvent("gista:follow-change",{detail:{followerId:me.id,followingId:profile.id,delta:-1}})); }
      return;
    }
    const { error } = await supabase.from("follows").insert({ follower_id: me.id, following_id: profile.id });
    if (!error) { setFollowing(true); setCounts((current) => ({ ...current, followers: current.followers + 1 })); window.dispatchEvent(new CustomEvent("gista:follow-change",{detail:{followerId:me.id,followingId:profile.id,delta:1}})); }
  }

  async function toggleLike(post: PublicPost) {
    if (!me) { router.push("/auth"); return; }
    setBusy(post.id + "l");
    const result = post.liked ? await supabase.from("likes").delete().eq("post_id", post.id).eq("user_id", me.id) : await supabase.from("likes").insert({ post_id: post.id, user_id: me.id });
    if (!result.error) setPosts((current) => current.map((item) => item.id === post.id ? { ...item, liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) } : item));
    setBusy(null);
  }

  async function toggleRepost(post: PublicPost) {
    if (!me) { router.push(`/auth?returnTo=${encodeURIComponent(`/profile/${username}`)}`); return; }
    setBusy(post.id + "r");
    const result = post.reposted ? await supabase.from("reposts").delete().eq("post_id", post.id).eq("user_id", me.id) : await supabase.from("reposts").insert({ post_id: post.id, user_id: me.id });
    if (!result.error) { if (!post.reposted) { const { data: original } = await supabase.from("posts").select("author_id,is_anonymous").eq("id",post.id).maybeSingle(); if (original?.author_id && original.author_id !== me.id && !original.is_anonymous) await supabase.from("notifications").insert({ recipient_id: original.author_id, actor_id: me.id, type: "repost", post_id: post.id }); } setPosts((current) => current.map((item) => item.id === post.id ? { ...item, reposted: !item.reposted, reposts: Math.max(0, item.reposts + (item.reposted ? -1 : 1)) } : item)); }
    setBusy(null);
  }

  async function share(post: PublicPost) {
    if (!me) { router.push("/auth"); return; }
    const url = window.location.origin + "/post/" + post.id;
    try {
      if (navigator.share) await navigator.share({ title: "Gista", text: post.body ?? "Check out this Post on Gista", url }); else await navigator.clipboard.writeText(url);
      const result = await supabase.from("shares").insert({ post_id: post.id, user_id: me.id });
      if (!result.error) setPosts((current) => current.map((item) => item.id === post.id ? { ...item, shares: item.shares + 1, status: item.status ?? "growing" } : item));
    } catch { /* User cancelled the native share sheet. */ }
  }

  if (loading) return <main className="content"><p>Loading profile…</p></main>;
  if (!profile) return <main className="content"><p>Profile not found.</p></main>;

  return <main className="profile-page">
    <header className="profile-header">
      <Link href="/" className="profile-back">‹ Home</Link>
      <strong>Profile</strong>
      <span className="profile-settings" aria-hidden="true" />
    </header>
    <section className="profile-wrap">
      <section className="profile-hero profile-hero-with-cover">
        <div className="profile-cover">{profile.cover_url && <img src={profile.cover_url} alt="" />}</div>
        <div className="profile-identity-row">
          <div className="profile-photo-wrap">
            <div className="profile-photo">
              {profile.avatar_url ? <img src={profile.avatar_url} alt="Profile" /> : <span>{profile.display_name?.[0]?.toUpperCase() ?? "G"}</span>}
            </div>
          </div>
        </div>
        <div className="profile-identity-copy">
          <h1 style={{ display: "block", width: "100%", maxWidth: "100%" }}><span className="profile-name-line" style={{ display: "inline-flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: 5, maxWidth: "100%", verticalAlign: "middle", whiteSpace: "nowrap" }}><span className="profile-display-name" style={{ display: "inline-block", minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{profile.display_name ?? "Gista User"}</span>{profile.id && <VerifiedBadge profileId={profile.id} />}</span></h1>
          <p className="profile-username">@{profile.username}</p>
          {profile.bio && <p className="profile-bio">{profile.bio}</p>}
        </div>
        <div className="profile-stats profile-stats-two">
          <Link className="profile-stat-item" href={"/profile/" + profile.username + "/followers"}><strong>{counts.followers}</strong><span>Followers</span></Link>
          <Link className="profile-stat-item" href={"/profile/" + profile.username + "/following"}><strong>{counts.following}</strong><span>Following</span></Link>
        </div>
        {me?.id !== profile.id && <div className="profile-actions"><button className="profile-primary" type="button" onClick={() => void toggleFollow()}>{following ? "Unfollow" : "Follow"}</button></div>}
      </section>
      <section className="profile-content" id="posts">
        <div className="section-title"><h2>Posts</h2><span>{counts.posts}</span></div>
        {privateMessage ? <div className="profile-empty"><h3>Private account</h3><p>{privateMessage}</p></div> : posts.length === 0 ? <div className="profile-empty"><h3>No Posts yet</h3><p>This user hasn’t shared any Posts yet.</p></div> : <div className="profile-gists profile-post-grid">
          {posts.map((post) => <article className="profile-gist" key={post.id}>
            <div className="post-head">
              <Link href={"/profile/" + profile.username} className="avatar" aria-label="Open profile">
                {profile.avatar_url ? <img src={profile.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} /> : (profile.display_name?.[0]?.toUpperCase() ?? "G")}
              </Link>
              <div className="identity"><Link href={"/profile/" + profile.username} style={{ display: "inline-flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", alignSelf: "flex-start", gap: 4, maxWidth: "100%", textDecoration: "none", lineHeight: 1.2 }}><strong style={{ display: "inline", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{profile.display_name ?? "Gista User"}</strong><VerifiedBadge profileId={profile.id} /></Link><span>@{profile.username} · {formatRelativeTime(post.created_at)}</span></div>
              <span className="category">{post.category}</span>
            </div>
            <Link className="profile-gist-content" href={"/post/" + post.id}>
              {post.body && <p className="post-text">{post.body}</p>}
              {post.content_type === "photo" && post.media_url && <img src={post.media_url} alt="Post" style={{ width: "100%", borderRadius: 16, marginTop: 10 }} />}
            </Link>
            {post.content_type === "voice" && post.media_url && <div className="profile-gist-voice"><VoiceNote src={post.media_url} durationHint={post.voice_duration_seconds} /></div>}
            <div className="actions">
              <button type="button" className={post.liked ? "liked" : ""} onClick={() => void toggleLike(post)} disabled={busy === post.id + "l"} aria-label="Like Post"><Heart size={18} fill={post.liked ? "currentColor" : "none"} /> {post.likes}</button>
              <Link className="feed-action-link" href={"/post/" + post.id + "?comments=1"} aria-label="Comments"><MessageCircle size={18} /> {post.responses}</Link>
              <button type="button" onClick={() => void share(post)} aria-label="Share Post"><Share2 size={18} /> {post.shares}</button>
              <button type="button" className={post.reposted ? "reposted-action" : ""} onClick={() => void toggleRepost(post)} disabled={busy === post.id + "r"} aria-label={post.reposted ? "Undo repost" : "Repost"}><Repeat2 size={18} /> {post.reposts}</button>
            </div>
          </article>)}
        </div>}
      </section>
    </section>
  </main>;
}
