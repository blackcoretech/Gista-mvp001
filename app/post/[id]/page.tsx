"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Heart, ImagePlus, Mic, MoreHorizontal, Repeat2, Share2, Square, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import VoicePlayer from "@/components/voice-player";
import VoiceNote from "@/components/VoiceNote";
import VerifiedBadge from "@/components/VerifiedBadge";
import { browserStorage, invalidateUserFeedCache } from "@/lib/feed-cache";

type Profile = { id: string; display_name: string | null; username: string | null; avatar_url: string | null };
type Reply = { id: string; body: string | null; content_type: string; media_url: string | null; voice_duration_seconds: number | null; created_at: string; author_id: string; profiles: Profile | null; isVerified?: boolean; likes: number; liked: boolean };
type Comment = { id: string; body: string | null; content_type: string; media_url: string | null; voice_duration_seconds: number | null; created_at: string; author_id: string; profiles: Profile | null; isVerified?: boolean; replies: Reply[]; likes: number; liked: boolean };
type Post = { id: string; repost_of_post_id?: string|null; author_id: string | null; body: string | null; content_type: string; media_url: string | null; voice_duration_seconds: number | null; category: string; status: string | null; created_at: string; profiles: Profile | null; isVerified?: boolean; is_anonymous?: boolean; anonymous_alias?: string | null; anonymous_avatar_color?: string | null };

function formatRelativeTime(value: string) {
  const created = new Date(value);
  const diff = Math.max(0, Date.now() - created.getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m ago";
  const hours = Math.floor(diff / 3600000);
  if (hours < 24) return hours + "h ago";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (created.toDateString() === yesterday.toDateString()) return "Yesterday";
  return created.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function Avatar({ profile }: { profile: Profile | null }) { return <div className="avatar">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="avatar-image" /> : profile?.display_name?.[0]?.toUpperCase() ?? "G"}</div>; }

export default function PostPage() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const supabase = useMemo(() => createClient(), []);
  const [post, setPost] = useState<Post | null>(null); const [repostOriginLabel,setRepostOriginLabel]=useState<string|null>(null); const [editing, setEditing] = useState(false); const [editText, setEditText] = useState(""); const [editCategory, setEditCategory] = useState(""); const [editPhoto, setEditPhoto] = useState<File | null>(null); const [editPhotoPreview, setEditPhotoPreview] = useState(""); const [editBusy, setEditBusy] = useState(false); const [commentsOnly, setCommentsOnly] = useState(false); const [menuOpen, setMenuOpen] = useState(false); const [menuBusy, setMenuBusy] = useState(false); const [comments, setComments] = useState<Comment[]>([]); const [editingCommentId, setEditingCommentId] = useState<string | null>(null); const [editCommentText, setEditCommentText] = useState(""); const [commentEditBusy, setCommentEditBusy] = useState(false); const [userId, setUserId] = useState<string | null>(null); const [text, setText] = useState(""); const [voice, setVoice] = useState<Blob | null>(null); const [voicePreviewUrl, setVoicePreviewUrl] = useState(""); const [recording, setRecording] = useState(false); const [showVoiceTools, setShowVoiceTools] = useState(false); const [seconds, setSeconds] = useState(0); const [replyText, setReplyText] = useState<Record<string, string>>({}); const [replyVoice, setReplyVoice] = useState<Record<string, Blob | null>>({}); const [replyRecording, setReplyRecording] = useState<string | null>(null); const [replySeconds, setReplySeconds] = useState<Record<string, number>>({}); const [likeCount, setLikeCount] = useState(0); const [liked, setLiked] = useState(false); const [reposted, setReposted] = useState(false); const [repostCount, setRepostCount] = useState(0); const [showDetails, setShowDetails] = useState(false); const [openReply, setOpenReply] = useState<string | null>(null); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [renderedAt, setRenderedAt] = useState<number | null>(null); const [isAdmin,setIsAdmin] = useState(false);
  const commentLoadSequence = useRef(0);
  useEffect(() => { const timer = window.setTimeout(() => setRenderedAt(Date.now()), 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => { let active = true; void supabase.auth.getUser().then(async ({data}) => { const uid=data.user?.id; if(!uid)return; const {data:admin}=await supabase.from("gista_admins").select("user_id").eq("user_id",uid).maybeSingle(); if(active)setIsAdmin(Boolean(admin)); }); return () => { active=false; }; }, [supabase]);
  useEffect(() => { if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("comments")==="1") setCommentsOnly(true); }, []);
  useEffect(() => { if (!voice) { setVoicePreviewUrl(""); return; } const url = URL.createObjectURL(voice); setVoicePreviewUrl(url); return () => URL.revokeObjectURL(url); }, [voice]);

  const recorder = useRef<MediaRecorder | null>(null); const chunks = useRef<Blob[]>([]); const timer = useRef<ReturnType<typeof setInterval> | null>(null); const replyRecorder = useRef<MediaRecorder | null>(null); const replyChunks = useRef<Blob[]>([]); const replyTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async (currentUserId: string | null) => {
    const sequence = ++commentLoadSequence.current;
    setError("");
    const [postResult, commentsResult, likeResult, repostResult] = await Promise.all([
      supabase.from("posts").select("id,author_id,body,content_type,media_url,voice_duration_seconds,category,status,created_at,is_anonymous,anonymous_alias,anonymous_avatar_color,repost_of_post_id").eq("id", id).single(),
      supabase.from("responses").select("id,body,content_type,media_url,voice_duration_seconds,created_at,author_id,replies(id,body,content_type,media_url,voice_duration_seconds,created_at,author_id)").eq("post_id", id).order("created_at", { ascending: true }),
      supabase.from("likes").select("post_id,user_id", { count: "exact" }).eq("post_id", id),
      supabase.from("reposts").select("post_id,user_id", { count: "exact" }).eq("post_id", id),
    ]);
    if (sequence !== commentLoadSequence.current) return;
    let resolvedPost = postResult.data;
    if (postResult.data?.is_anonymous || postResult.error) {
      const anonymousResult = await supabase.rpc("get_anonymous_post_detail", { p_post_id: id });
      const anonymousRow = Array.isArray(anonymousResult.data) ? anonymousResult.data[0] : anonymousResult.data;
      if (anonymousResult.error || !anonymousRow) { setError(postResult.error?.message ?? "This anonymous post is not available yet."); setLoading(false); return; }
      resolvedPost = anonymousRow;
    }
    const rawPost = resolvedPost as Omit<Post, "profiles">;const repostTargetId=rawPost.repost_of_post_id??id;const effectiveRepostResult=repostTargetId===id?repostResult:await supabase.from("reposts").select("post_id,user_id",{count:"exact"}).eq("post_id",repostTargetId);if(rawPost.repost_of_post_id){const originResult=await supabase.from("posts").select("id,author_id,is_anonymous,anonymous_alias").eq("id",rawPost.repost_of_post_id).maybeSingle();if(originResult.data){if(originResult.data.is_anonymous)setRepostOriginLabel(originResult.data.anonymous_alias??"Anonymous");else{const originProfile=await supabase.from("profiles").select("display_name,username").eq("id",originResult.data.author_id).maybeSingle();setRepostOriginLabel(originProfile.data?.display_name??originProfile.data?.username??"Original author");}}}
    const rawComments = (commentsResult.data ?? []) as Array<Omit<Comment, "profiles" | "replies" | "likes" | "liked"> & { replies: Array<Omit<Reply, "profiles" | "likes" | "liked">> }>;
    if (commentsResult.error) setError(commentsResult.error.message);
    // Show the post and comment text as soon as the first data batch arrives.
    // Profile names, verification badges, and like states are enriched immediately afterward.
    setPost({ ...rawPost, profiles: null, isVerified: false } as Post);
    setComments(rawComments.map((item) => ({ ...item, profiles: null, isVerified: false, likes: 0, liked: false, replies: (item.replies ?? []).map((reply) => ({ ...reply, profiles: null, isVerified: false, likes: 0, liked: false })) })) as Comment[]);
    setLoading(false);
    const commentIds = rawComments.map((item) => item.id); const replyIds = rawComments.flatMap((item) => (item.replies ?? []).map((reply) => reply.id));
    const authorIds = [rawPost.author_id, ...rawComments.map((item) => item.author_id), ...rawComments.flatMap((item) => (item.replies ?? []).map((reply) => reply.author_id))].filter((value): value is string => Boolean(value)); const uniqueAuthorIds = [...new Set(authorIds)];
    const [profilesResult, commentLikesResult, replyLikesResult, myLikeResult, verificationResult, commentVerificationResult] = await Promise.all([
      uniqueAuthorIds.length ? supabase.from("profiles").select("id,display_name,username,avatar_url").in("id", uniqueAuthorIds) : Promise.resolve({ data: [] as Profile[] }),
      commentIds.length ? supabase.from("response_likes").select("response_id,user_id").in("response_id", commentIds) : Promise.resolve({ data: [] as { response_id: string; user_id: string }[] }),
      replyIds.length ? supabase.from("reply_likes").select("reply_id,user_id").in("reply_id", replyIds) : Promise.resolve({ data: [] as { reply_id: string; user_id: string }[] }),
      currentUserId ? supabase.from("likes").select("post_id").eq("post_id", id).eq("user_id", currentUserId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      rawPost.author_id ? supabase.from("verified_profiles").select("profile_id").eq("profile_id", rawPost.author_id).maybeSingle() : Promise.resolve({ data: null }),
      uniqueAuthorIds.length ? supabase.from("verified_profiles").select("profile_id").in("profile_id", uniqueAuthorIds) : Promise.resolve({ data: [] as { profile_id: string }[] }),
    ]);
    if (sequence !== commentLoadSequence.current) return;
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile as Profile]));
    const verifiedAuthorIds = new Set((commentVerificationResult.data ?? []).map((item) => item.profile_id));
    const commentLikes: Record<string, number> = {}; const replyLikes: Record<string, number> = {}; const likedComments = new Set<string>(); const likedReplies = new Set<string>();
    (commentLikesResult.data ?? []).forEach((item) => { commentLikes[item.response_id] = (commentLikes[item.response_id] ?? 0) + 1; if (item.user_id === currentUserId) likedComments.add(item.response_id); });
    (replyLikesResult.data ?? []).forEach((item) => { replyLikes[item.reply_id] = (replyLikes[item.reply_id] ?? 0) + 1; if (item.user_id === currentUserId) likedReplies.add(item.reply_id); });
    setPost({ ...rawPost, profiles: rawPost.is_anonymous ? null : profiles.get(rawPost.author_id) ?? null, isVerified: rawPost.is_anonymous ? false : Boolean(verificationResult.data) } as Post); setLikeCount(likeResult.count ?? 0); setLiked(Boolean(myLikeResult.data)); setReposted(Boolean(effectiveRepostResult.data?.some((row) => row.user_id === currentUserId))); setRepostCount(effectiveRepostResult.count ?? 0);
    setComments(rawComments.map((item) => ({ ...item, profiles: profiles.get(item.author_id) ?? null, isVerified: verifiedAuthorIds.has(item.author_id), likes: commentLikes[item.id] ?? 0, liked: likedComments.has(item.id), replies: (item.replies ?? []).map((reply) => ({ ...reply, profiles: profiles.get(reply.author_id) ?? null, isVerified: verifiedAuthorIds.has(reply.author_id), likes: replyLikes[reply.id] ?? 0, liked: likedReplies.has(reply.id) })) })));
    setLoading(false);
  }, [id, supabase]);

  useEffect(() => { const params = new URLSearchParams(window.location.search); if (params.get("dna") === "1") setShowDetails(true); setCommentsOnly(params.get("comments") === "1"); }, []);

  useEffect(() => { let active = true; void supabase.auth.getSession().then(({ data }) => { if (!active) return; const uid = data.session?.user?.id ?? null; setUserId(uid); void load(uid); }); return () => { active = false; }; }, [load, supabase]);

  // Keep the detail-page comment list and count in sync with comments created or removed by any user.
  // Reloading from the database replaces the list, so the local submit and Realtime event cannot double-count.
  useEffect(() => {
    const channel = supabase
      .channel(`post-responses-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "responses", filter: `post_id=eq.${id}` }, () => {
        void load(userId);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load, supabase, userId]);
  function authRequired() { if (userId) return true; const returnTo = `${window.location.pathname}${window.location.search}`; router.push(`/auth?returnTo=${encodeURIComponent(returnTo)}`); return false; }
  function startEditPost() { if (!post || userId !== post.author_id || menuBusy || editBusy) return; setMenuOpen(false); setEditText(post.body ?? ""); setEditCategory(post.category); setEditPhoto(null); setEditPhotoPreview(post.content_type === "photo" ? (post.media_url ?? "") : ""); setEditing(true); }
  function cancelEditPost() { if (editPhotoPreview && editPhotoPreview !== post?.media_url) URL.revokeObjectURL(editPhotoPreview); setEditPhoto(null); setEditPhotoPreview(""); setEditing(false); }
  function handleEditPhoto(file: File | null) { if (!file) return; if (!["image/jpeg","image/png","image/webp"].includes(file.type)) { setError("Use a JPG, PNG, or WebP image."); return; } if (file.size > 10 * 1024 * 1024) { setError("Post photos must be 10MB or smaller."); return; } if (editPhotoPreview && editPhotoPreview !== post?.media_url) URL.revokeObjectURL(editPhotoPreview); setEditPhoto(file); setEditPhotoPreview(URL.createObjectURL(file)); setError(""); }
  async function saveEditPost() { if (!userId || !post || userId !== post.author_id || editBusy) return; if (post.content_type === "text" && !editText.trim()) { setError("Write something before saving."); return; } setEditBusy(true); setError(""); let mediaUrl = post.media_url; if (post.content_type === "photo" && editPhoto) { const path = `${userId}/${crypto.randomUUID()}.jpg`; const upload = await supabase.storage.from("gist-media").upload(path, editPhoto, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false }); if (upload.error) { setError(upload.error.message); setEditBusy(false); return; } mediaUrl = supabase.storage.from("gist-media").getPublicUrl(path).data.publicUrl; } const result = await supabase.from("posts").update({ body: editText.trim() || null, category: editCategory, media_url: mediaUrl }).eq("id", id).eq("author_id", userId).select("id,body,category,media_url").single(); if (result.error || !result.data) { setError(result.error?.message ?? "Post could not be updated. Please try again."); setEditBusy(false); return; } const updated = result.data; setPost((current) => current ? { ...current, body: updated.body, category: updated.category, media_url: updated.media_url } : current); invalidateUserFeedCache(browserStorage(), userId); window.dispatchEvent(new CustomEvent("gista:post-updated", { detail: { postId: id, body: updated.body, category: updated.category, media_url: updated.media_url } })); setEditBusy(false); cancelEditPost(); }
  async function deletePost() { if (!userId || !post || userId !== post.author_id || menuBusy) return; setMenuBusy(true); setMenuOpen(false); setError(""); const result = await supabase.from("posts").delete().eq("id", id).eq("author_id", userId).select("id").maybeSingle(); if (result.error) { setError(result.error.message); setMenuBusy(false); return; } if (!result.data) { setError("The Post could not be deleted. Please refresh and try again."); setMenuBusy(false); return; } router.replace("/profile"); router.refresh(); }
  async function adminDeletePost() { if (!userId || !post || !isAdmin || menuBusy) return; const reason = window.prompt("Why are you removing this Post?"); if (!reason?.trim()) return; setMenuBusy(true); setMenuOpen(false); setError(""); const result = await supabase.rpc("admin_delete_post", { p_post_id: id, p_reason: reason.trim() }); setMenuBusy(false); if (result.error) { setError(result.error.message); return; } if (result.data !== true) { setError("This Post has already been removed or is unavailable."); return; } invalidateUserFeedCache(browserStorage(), userId); try { const key = `gista:deleted-post-ids:${userId}`; const current = JSON.parse(window.sessionStorage.getItem(key) || "[]") as string[]; window.sessionStorage.setItem(key, JSON.stringify([...new Set([...current, id])])); } catch {} window.dispatchEvent(new CustomEvent("gista:post-deleted", { detail: { postId: id } })); window.alert("Post removed. The author has been notified."); router.replace("/"); router.refresh(); }
  async function hidePost() { if (!userId || !post || userId !== post.author_id || menuBusy) return; setMenuBusy(true); const result = await supabase.from("not_interested").upsert({ user_id: userId, post_id: id }, { onConflict: "user_id,post_id" }); if (result.error) { setError(result.error.message); setMenuBusy(false); return; } router.back(); }
  async function reportPost() { if (!authRequired() || menuBusy) return; const reason = window.prompt("Why are you reporting this Post?\n\nExamples: harassment, inappropriate content, spam, scam, impersonation."); if (!reason?.trim()) return; const details = window.prompt("Add any helpful details (optional):") ?? ""; setMenuBusy(true); setMenuOpen(false); const result = await supabase.from("reports").insert({ reporter_id: userId, post_id: id, reason: reason.trim().slice(0, 120), details: details.trim().slice(0, 2000) || null }); setMenuBusy(false); if (result.error) { setError(result.error.message); return; } window.alert("Thank you. Your report has been sent to Gista for review."); }
  async function togglePostLike() { if (!authRequired()) return; const next = !liked; setLiked(next); setLikeCount((count) => Math.max(0, count + (next ? 1 : -1))); const result = next ? await supabase.from("likes").insert({ post_id: id, user_id: userId }) : await supabase.from("likes").delete().eq("post_id", id).eq("user_id", userId); if (result.error) { setLiked(!next); setLikeCount((count) => Math.max(0, count + (next ? -1 : 1))); setError(result.error.message); } }
  async function toggleRepost() { if (!authRequired()) return; const next = !reposted; setReposted(next); setRepostCount((count) => Math.max(0, count + (next ? 1 : -1))); const result = next ? await supabase.rpc("create_repost_activity", { p_post_id: post?.repost_of_post_id ?? id }) : await supabase.rpc("undo_repost_activity", { p_post_id: post?.repost_of_post_id ?? id }); if (result.error) { setReposted(!next); setRepostCount((count) => Math.max(0, count + (next ? -1 : 1))); setError(result.error.message); } else { try { window.sessionStorage.setItem("gista:personal-activity-dirty","1"); } catch {} } }
  async function sharePost() { if (!authRequired()) return; const url = `${window.location.origin}/post/${id}`; try { if (navigator.share) await navigator.share({ title: "Gista", text: post?.body ?? "Check out this Post on Gista", url }); else await navigator.clipboard.writeText(url); await supabase.from("shares").insert({ post_id: id, user_id: userId }); } catch {} }
  function stopRecording() { if (recorder.current?.state === "recording") recorder.current.stop(); if (timer.current) clearInterval(timer.current); timer.current = null; setRecording(false); }
  async function startRecording() { if (!authRequired()) return; try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks.current = []; const mediaRecorder = new MediaRecorder(stream); recorder.current = mediaRecorder; let elapsed = 0; setSeconds(0); mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); }; mediaRecorder.onstop = () => { stream.getTracks().forEach((track) => track.stop()); setVoice(new Blob(chunks.current, { type: mediaRecorder.mimeType || "audio/webm" })); }; mediaRecorder.start(); setRecording(true); timer.current = setInterval(() => { elapsed += 1; setSeconds(elapsed); if (elapsed >= 60) stopRecording(); }, 1000); } catch { setError("Microphone access is required for a voice comment."); } }
  async function postComment() {
    if ((!text.trim() && !voice) || loading) return;
    setError("");
    // Resolve the authenticated user at submit time. Initial page session state
    // can become stale; responses RLS requires author_id to match auth.uid().
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const currentUserId = authData.user?.id ?? null;
    if (authError || !currentUserId) {
      setUserId(null);
      const returnTo = window.location.pathname + window.location.search;
      router.push(`/auth?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    setUserId(currentUserId);
    let mediaUrl: string | null = null;
    if (voice) {
      const path = currentUserId + "/" + crypto.randomUUID() + ".webm";
      const upload = await supabase.storage.from("gist-audio").upload(path, voice, { contentType: voice.type || "audio/webm" });
      if (upload.error) { setError(upload.error.message); return; }
      mediaUrl = supabase.storage.from("gist-audio").getPublicUrl(path).data.publicUrl;
    }
    const result = await supabase.from("responses").insert({
      post_id: id,
      author_id: currentUserId,
      content_type: voice ? "voice" : "text",
      body: voice ? null : text.trim(),
      media_url: mediaUrl,
      voice_duration_seconds: voice ? seconds : null,
      transcript_status: voice ? "pending" : "not_applicable",
    }).select("id").single();
    if (result.error) { setError(result.error.message); return; }
    setText("");
    setVoice(null);
    setSeconds(0);
    void load(currentUserId);
  }
  function startEditComment(comment: Comment) { if (comment.author_id !== userId || comment.content_type !== "text") return; setEditingCommentId(comment.id); setEditCommentText(comment.body ?? ""); setError(""); }
  function cancelEditComment() { if (commentEditBusy) return; setEditingCommentId(null); setEditCommentText(""); }
  async function saveCommentEdit(comment: Comment) {
    const body = editCommentText.trim();
    if (!userId || comment.author_id !== userId || !body || commentEditBusy) return;
    setCommentEditBusy(true); setError("");
    const result = await supabase.from("responses").update({ body }).eq("id", comment.id).eq("author_id", userId).select("id,body").maybeSingle();
    if (result.error || !result.data) { setError(result.error?.message ?? "Your comment could not be updated. Please try again."); setCommentEditBusy(false); return; }
    setComments(items => items.map(item => item.id === comment.id ? { ...item, body: result.data!.body } : item));
    setEditingCommentId(null); setEditCommentText(""); setCommentEditBusy(false);
  }
  async function deleteComment(comment: Comment) {
    if (!userId || comment.author_id !== userId || commentEditBusy) return;
    if (!window.confirm("Delete this comment and its replies? This cannot be undone.")) return;
    setCommentEditBusy(true); setError("");
    const result = await supabase.from("responses").delete().eq("id", comment.id).eq("author_id", userId).select("id").maybeSingle();
    if (result.error || !result.data) { setError(result.error?.message ?? "Your comment could not be deleted. Please refresh and try again."); setCommentEditBusy(false); return; }
    setComments(items => items.filter(item => item.id !== comment.id));
    setEditingCommentId(null); setEditCommentText(""); setCommentEditBusy(false);
  }
  async function toggleCommentLike(comment: Comment) { if (!authRequired()) return; const next = !comment.liked; const result = next ? await supabase.from("response_likes").insert({ response_id: comment.id, user_id: userId }) : await supabase.from("response_likes").delete().eq("response_id", comment.id).eq("user_id", userId); if (!result.error) setComments((items) => items.map((item) => item.id === comment.id ? { ...item, liked: next, likes: Math.max(0, item.likes + (next ? 1 : -1)) } : item)); else setError(result.error.message); }
  async function toggleReplyLike(commentId: string, reply: Reply) { if (!authRequired()) return; const next = !reply.liked; const result = next ? await supabase.from("reply_likes").insert({ reply_id: reply.id, user_id: userId }) : await supabase.from("reply_likes").delete().eq("reply_id", reply.id).eq("user_id", userId); if (!result.error) setComments((items) => items.map((item) => item.id === commentId ? { ...item, replies: item.replies.map((entry) => entry.id === reply.id ? { ...entry, liked: next, likes: Math.max(0, entry.likes + (next ? 1 : -1)) } : entry) } : item)); else setError(result.error.message); }
  function stopReplyRecording() { if (replyRecorder.current?.state === "recording") replyRecorder.current.stop(); if (replyTimer.current) clearInterval(replyTimer.current); replyTimer.current = null; setReplyRecording(null); }
  async function startReplyRecording(commentId: string) { if (!authRequired()) return; try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); replyChunks.current = []; const mediaRecorder = new MediaRecorder(stream); replyRecorder.current = mediaRecorder; let elapsed = 0; setReplySeconds((current) => ({ ...current, [commentId]: 0 })); mediaRecorder.ondataavailable = (event) => { if (event.data.size) replyChunks.current.push(event.data); }; mediaRecorder.onstop = () => { stream.getTracks().forEach((track) => track.stop()); setReplyVoice((current) => ({ ...current, [commentId]: new Blob(replyChunks.current, { type: mediaRecorder.mimeType || "audio/webm" }) })); }; mediaRecorder.start(); setReplyRecording(commentId); replyTimer.current = setInterval(() => { elapsed += 1; setReplySeconds((current) => ({ ...current, [commentId]: elapsed })); if (elapsed >= 60) stopReplyRecording(); }, 1000); } catch { setError("Microphone access is required for a voice reply."); } }
  async function postReply(comment: Comment) { if (!authRequired()) return; const body = (replyText[comment.id] ?? "").trim(); const voiceReply = replyVoice[comment.id] ?? null; if (!body && !voiceReply) return; let mediaUrl: string | null = null; if (voiceReply) { const path = `${userId}/${crypto.randomUUID()}.webm`; const upload = await supabase.storage.from("gist-audio").upload(path, voiceReply, { contentType: voiceReply.type || "audio/webm" }); if (upload.error) { setError(upload.error.message); return; } mediaUrl = supabase.storage.from("gist-audio").getPublicUrl(path).data.publicUrl; } const result = await supabase.from("replies").insert({ response_id: comment.id, author_id: userId, content_type: voiceReply ? "voice" : "text", body: voiceReply ? null : body, media_url: mediaUrl, voice_duration_seconds: voiceReply ? (replySeconds[comment.id] ?? 0) : null, transcript_status: voiceReply ? "pending" : "not_applicable" }).select("id").single(); if (result.error) { setError(result.error.message); return; } setReplyText((current) => ({ ...current, [comment.id]: "" })); setReplyVoice((current) => ({ ...current, [comment.id]: null })); setReplySeconds((current) => ({ ...current, [comment.id]: 0 })); setOpenReply(null); void load(userId); }

  if (loading) return <main className="content"><div className="feed-skeleton"><div className="skeleton-post"/><div className="skeleton-post"/></div></main>;
  if (!post) return <main className="content"><Link href="/">← Back Home</Link><div className="empty-state"><h3>Post not found</h3><p>{error || "This Post may have been removed."}</p></div></main>;

  const voiceComments = comments.filter((item) => item.content_type === "voice").length; const textComments = comments.length - voiceComments; const participants = new Set([post.author_id, ...comments.map((item) => item.author_id), ...comments.flatMap((item) => item.replies.map((reply) => reply.author_id))]).size; const ageHours = Math.max(1, ((renderedAt ?? Date.parse(post.created_at)) - Date.parse(post.created_at)) / 3600000); const commentGrowth = (comments.length / ageHours).toFixed(1); const voiceMix = Math.round((voiceComments / Math.max(1, comments.length)) * 100); const textMix = 100 - voiceMix;
  const statusLabel = post.status ? post.status.charAt(0).toUpperCase() + post.status.slice(1) : "Growing";
  const isOwner = userId === post.author_id;
  const showComments = true;

  return <main className="app-shell">
    <header className="simple-header"><button className="back-link" onClick={() => router.back()}><ArrowLeft size={18}/><span>Back</span></button><strong>Post</strong>{<div className="post-owner-menu"><button className="icon-btn" type="button" aria-label="Post options" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><MoreHorizontal size={20}/></button>{menuOpen && <div className="post-menu" role="menu">{isOwner ? <><button type="button" onClick={startEditPost} disabled={menuBusy || editBusy}>Edit Post</button><button type="button" onClick={() => void hidePost()} disabled={menuBusy || editBusy}>Hide Post</button><button type="button" className="danger" onClick={() => void (isAdmin ? adminDeletePost() : deletePost())} disabled={menuBusy || editBusy}>Delete Post</button></> : <><button type="button" onClick={() => void reportPost()} disabled={menuBusy}>Report Post</button>{isAdmin&&<button type="button" className="danger" onClick={() => void adminDeletePost()} disabled={menuBusy}>Delete Post</button>}</>}</div>}</div>}</header>
    <section className="content post-detail-content">
      {editing && isOwner ? <section className="post-edit-card"><div className="post-edit-header"><strong>Edit Post</strong><button type="button" onClick={cancelEditPost} disabled={editBusy}>Cancel</button></div><textarea value={editText} onChange={(event) => setEditText(event.target.value)} maxLength={5000} placeholder={post.content_type === "voice" ? "Add or edit the text accompanying your voice Post (optional)…" : "Say something worth sharing…"}/>{post.content_type === "photo" && <div className="post-edit-photo"><label htmlFor="edit-post-photo"><ImagePlus size={18}/><span>Change photo</span></label><input id="edit-post-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { handleEditPhoto(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }}/>{editPhotoPreview && <img src={editPhotoPreview} alt="Post preview"/>}</div>}<select value={editCategory} onChange={(event) => setEditCategory(event.target.value)}><option value="">No category</option>{["Music","Art","Banter","Fun","Gossip","Sports","Movies / Entertainment","Relationships","Business"].map((item) => <option key={item} value={item}>{item}</option>)}</select>{error && <div className="auth-message">{error}</div>}<button type="button" className="primary" onClick={() => void saveEditPost()} disabled={editBusy}>{editBusy ? "Saving…" : "Save Changes"}</button></section> : null}
      
      <article className={`post post-detail${post.is_anonymous ? " anonymous-post-detail" : ""}`}>
        {post.repost_of_post_id&&<div className="repost-origin-note"><Repeat2 size={14}/> Reposted · Originally posted by {repostOriginLabel??"original author"}</div>}<div className="post-head">{post.is_anonymous ? <span aria-label="Anonymous post" style={{width:42,height:42,borderRadius:"50%",background:post.anonymous_avatar_color||"#7B2FFF",display:"grid",placeItems:"center",fontSize:20}}>👻</span> : <Link href={post.profiles?.username ? `/profile/${post.profiles.username}` : "/profile"}><Avatar profile={post.profiles}/></Link>}<div className="identity">{post.is_anonymous ? <strong style={{color:"#7B2FFF"}}>{post.anonymous_alias||"Anonymous"}</strong> : <><Link href={post.profiles?.username ? `/profile/${post.profiles.username}` : "/profile"}><strong>{post.profiles?.display_name ?? "Gista User"}</strong>{post.author_id && <VerifiedBadge profileId={post.author_id} />}</Link><span>@{post.profiles?.username ?? "user"}</span></>}<span>{formatRelativeTime(post.created_at)}</span></div><span className="category">{post.category}</span></div>
        {post.body && <p className="post-text">{post.body}</p>}
        {post.content_type === "photo" && post.media_url && <div className="post-media"><img src={post.media_url} alt="Post" className="gist-media"/></div>}
        {post.content_type === "voice" && post.media_url && <VoicePlayer src={post.media_url} />}
        <div className="post-actions"><button type="button" className={liked ? "post-like-action liked" : "post-like-action"} onClick={() => void togglePostLike()}><Heart size={18} fill={liked ? "currentColor" : "none"}/><span>{likeCount}</span></button><button type="button" onClick={() => { document.getElementById("post-comments")?.scrollIntoView({behavior:"smooth",block:"start"}); }}><span>💬</span><span>{comments.length}</span></button><button type="button" onClick={() => void sharePost()}><Share2 size={18}/></button><button type="button" className={reposted ? "post-repost-action reposted-action" : "post-repost-action"} onClick={() => void toggleRepost()} aria-label={reposted ? "Undo repost" : "Repost"}><Repeat2 size={18}/><span>{repostCount}</span></button></div>
      </article>
      {showComments && <section id="post-comments" className="comments-section comments-only">
        <h2>Comments</h2>
        <div className="comment-composer"><textarea id="comment-box" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a comment…" rows={2}/><div className="comment-composer-tools"><button type="button" className="comment-voice-toggle" aria-expanded={showVoiceTools} onClick={() => setShowVoiceTools((open) => !open)}><Mic size={17}/> {recording ? "Recording voice comment" : voice ? "Voice comment ready" : "Add voice comment"}</button></div>{(showVoiceTools || recording || voice) && <div className="voice-recorder-card voice-comment-recorder"><div className="voice-recorder-heading"><span className="voice-recorder-live">{recording ? <><span className="recording-dot"/> Recording voice comment</> : voice ? "Voice comment ready" : "Add a voice comment"}</span><span>{seconds}s <span className="voice-limit">/ 60s</span></span></div><button type="button" className={recording ? "voice-record-main is-recording" : "voice-record-main"} onClick={() => recording ? stopRecording() : void startRecording()}>{recording ? <><Square size={18} fill="currentColor"/> Stop recording</> : <><Mic size={20}/> {voice ? "Record again" : "Record voice comment"}</>}</button>{voice&&voicePreviewUrl&&<div className="voice-preview-panel"><div className="voice-preview-label"><span>Preview voice comment</span><span>{seconds}s</span></div><VoiceNote src={voicePreviewUrl} durationHint={seconds}/><button type="button" className="voice-discard-button" onClick={()=>{setVoice(null);setSeconds(0);setShowVoiceTools(false);}}><Trash2 size={16}/> Delete recording</button></div>}</div>}<div className="comment-composer-actions"><button type="button" className="primary" onClick={() => void postComment()} disabled={!text.trim() && !voice}>Post comment</button></div></div>
        {error&&<p className="auth-message">{error}</p>}
        <div className="comments-list">{comments.length===0?<p className="profile-empty">No comments yet. Be the first to comment.</p>:comments.map((comment)=><article className="comment" key={comment.id}>
          <div className="comment-head"><Avatar profile={comment.profiles}/><div><span style={{display:"inline-flex",alignItems:"center",gap:4}}><strong className="comment-display-name">{comment.profiles?.display_name??"Gista User"}</strong>{comment.author_id && <VerifiedBadge profileId={comment.author_id} />}</span><span className="comment-meta"><strong className="comment-username">@{comment.profiles?.username??"user"}</strong><span className="comment-timestamp"> · {formatRelativeTime(comment.created_at)}</span></span></div></div>
          {editingCommentId===comment.id ? <div className="reply-composer"><textarea value={editCommentText} onChange={event=>setEditCommentText(event.target.value)} rows={3} maxLength={5000} aria-label="Edit comment"/><div className="comment-composer-actions"><button type="button" className="primary" disabled={commentEditBusy || !editCommentText.trim()} onClick={()=>void saveCommentEdit(comment)}>{commentEditBusy ? "Saving…" : "Save edit"}</button><button type="button" className="voice-record" disabled={commentEditBusy} onClick={cancelEditComment}>Cancel</button></div></div> : comment.body&&<p>{comment.body}</p>}{comment.content_type==="voice"&&comment.media_url&&<VoicePlayer src={comment.media_url} />}<div className="comment-actions"><button type="button" className={comment.liked?"response-like liked":"response-like"} onClick={()=>void toggleCommentLike(comment)}><Heart size={16} fill={comment.liked?"currentColor":"none"}/> <span className="like-count">{comment.likes}</span></button><button type="button" onClick={()=>setOpenReply((current)=>current===comment.id?null:comment.id)}>Reply {comment.replies.length?`(${comment.replies.length})`:""}</button>{comment.author_id===userId&&<>{comment.content_type==="text"&&<button type="button" disabled={commentEditBusy} onClick={()=>startEditComment(comment)}>Edit</button>}<button type="button" disabled={commentEditBusy} onClick={()=>void deleteComment(comment)}>Delete</button></>}</div>
          {comment.replies.length>0&&<div className="replies-list">{comment.replies.map((reply)=><div className="reply" key={reply.id}><div className="reply-content"><div className="comment-head"><Avatar profile={reply.profiles}/><div><span style={{display:"inline-flex",alignItems:"center",gap:4}}><strong className="comment-display-name">{reply.profiles?.display_name??"Gista User"}</strong>{reply.author_id && <VerifiedBadge profileId={reply.author_id} />}</span><span className="comment-meta"><strong className="comment-username">@{reply.profiles?.username??"user"}</strong><span className="comment-timestamp"> · {formatRelativeTime(reply.created_at)}</span></span></div></div>{reply.body&&<p>{reply.body}</p>}{reply.content_type==="voice"&&reply.media_url&&<VoicePlayer src={reply.media_url} />}<div className="comment-actions"><button type="button" className={reply.liked?"reply-like liked":"reply-like"} style={reply.liked?{color:"#7c3aed"}:undefined} onClick={()=>void toggleReplyLike(comment.id,reply)}><Heart size={15} fill={reply.liked?"#7c3aed":"none"} color={reply.liked?"#7c3aed":"currentColor"}/> <span className="like-count" style={reply.liked?{color:"#7c3aed"}:undefined}>{reply.likes}</span></button></div></div></div>)}</div>}
          {openReply===comment.id&&<div className="reply-composer"><textarea value={replyText[comment.id]??""} onChange={(event)=>setReplyText((current)=>({...current,[comment.id]:event.target.value}))} placeholder="Write a reply…" rows={2}/><div className="comment-composer-actions"><button type="button" className={replyRecording===comment.id?"voice-record recording":"voice-record"} onClick={()=>replyRecording===comment.id?stopReplyRecording():void startReplyRecording(comment.id)}>{replyRecording===comment.id?<><Square size={15} fill="currentColor"/> Stop {replySeconds[comment.id]??0}s</>:<><Mic size={16}/> Voice reply</>}</button><button type="button" className="primary" onClick={()=>void postReply(comment)} disabled={!((replyText[comment.id]??"").trim())&&!replyVoice[comment.id]}>Post reply</button></div></div>}
        </article>)}</div>
      </section>}
    </section>
  </main>;
}
