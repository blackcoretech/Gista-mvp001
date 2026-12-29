"use client";

import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {useParams,useRouter} from "next/navigation";
import {ArrowLeft,Send,MessageCircle,Check,CheckCheck,MoreVertical,Palette,Clock3,ImagePlus,ShieldAlert,Ban,Trash2,X} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import styles from "./conversation.module.css";

type Profile={id:string;username:string|null;display_name:string|null;avatar_url:string|null};
type Message={id:string;conversation_id:string;sender_id:string;body:string;created_at:string;edited_at:string|null;deleted_at:string|null;delivered_at:string|null;read_at:string|null;expires_at:string|null};
type Theme="purple_gradient"|"deep_blue"|"custom";
type ConversationPrefs={chat_theme:Theme;wallpaper_url:string|null;disappearing_seconds:number};

export default function ConversationPage(){
 const params=useParams<{id:string}>();const conversationId=params.id;const router=useRouter();
 const supabase=useMemo(()=>createClient(),[]);
 const [userId,setUserId]=useState<string|null>(null);const [other,setOther]=useState<Profile|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);const [body,setBody]=useState("");
 const [loading,setLoading]=useState(true);const [sending,setSending]=useState(false);const [error,setError]=useState("");
 const [prefs,setPrefs]=useState<ConversationPrefs>({chat_theme:"purple_gradient",wallpaper_url:null,disappearing_seconds:0});
 const [menuOpen,setMenuOpen]=useState(false);const [settingsOpen,setSettingsOpen]=useState(false);const [busy,setBusy]=useState(false);
 const fileRef=useRef<HTMLInputElement>(null);const bottomRef=useRef<HTMLDivElement>(null);
 const load=useCallback(async(uid:string)=>{
  setError("");
  const {data:membership,error:memberError}=await supabase.from("chat_members").select("conversation_id").eq("conversation_id",conversationId).eq("user_id",uid).maybeSingle();
  if(memberError){setError(memberError.message);setLoading(false);return}
  if(!membership){setError("You don’t have access to this conversation.");setLoading(false);return}
  const [{data:members,error:membersError},{data:rows,error:messagesError},{data:conversation,error:conversationError}]=await Promise.all([
   supabase.from("chat_members").select("user_id").eq("conversation_id",conversationId),
   supabase.from("chat_messages").select("id,conversation_id,sender_id,body,created_at,edited_at,deleted_at,delivered_at,read_at,expires_at").eq("conversation_id",conversationId).is("deleted_at",null).or("expires_at.is.null,expires_at.gt."+new Date().toISOString()).order("created_at",{ascending:true}),
   supabase.from("chat_conversations").select("chat_theme,wallpaper_url,disappearing_seconds").eq("id",conversationId).maybeSingle()
  ]);
  if(membersError||messagesError||conversationError){setError(membersError?.message??messagesError?.message??conversationError?.message??"Could not load conversation.");setLoading(false);return}
  const otherId=(members??[]).find(m=>m.user_id!==uid)?.user_id;
  if(otherId){const {data:profile}=await supabase.from("profiles").select("id,username,display_name,avatar_url").eq("id",otherId).maybeSingle();setOther(profile??null)}else setOther(null);
  setMessages((rows??[]) as Message[]);
  if(conversation)setPrefs({chat_theme:conversation.chat_theme??"purple_gradient",wallpaper_url:conversation.wallpaper_url??null,disappearing_seconds:conversation.disappearing_seconds??0});
  await supabase.rpc("gista_chat_mark_delivered",{p_conversation_id:conversationId});
  await supabase.rpc("gista_chat_mark_read",{p_conversation_id:conversationId});
  setLoading(false);
 },[conversationId,supabase]);
 useEffect(()=>{let alive=true;let channel:ReturnType<typeof supabase.channel>|null=null;
  supabase.auth.getUser().then(({data})=>{if(!alive)return;const uid=data.user?.id??null;setUserId(uid);if(!uid){setError("Please sign in to view this conversation.");setLoading(false);return}
   void load(uid);
   channel=supabase.channel("gista-conversation-"+conversationId).on("postgres_changes",{event:"*",schema:"public",table:"chat_messages",filter:"conversation_id=eq."+conversationId},()=>{void load(uid)}).on("postgres_changes",{event:"UPDATE",schema:"public",table:"chat_conversations",filter:"id=eq."+conversationId},()=>{void load(uid)}).subscribe();
  });
  return()=>{alive=false;if(channel)void supabase.removeChannel(channel)};
 },[conversationId,load,supabase]);
 useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"})},[messages]);
 useEffect(()=>{const timer=window.setInterval(()=>setMessages(current=>current.filter(message=>!message.expires_at||new Date(message.expires_at).getTime()>Date.now())),1000);return()=>window.clearInterval(timer)},[]);
 async function send(e:React.FormEvent){e.preventDefault();const value=body.trim();if(!value||!userId||sending)return;setSending(true);setError("");
  const {data,error:sendError}=await supabase.from("chat_messages").insert({conversation_id:conversationId,sender_id:userId,body:value}).select("id,conversation_id,sender_id,body,created_at,edited_at,deleted_at,delivered_at,read_at,expires_at").single();
  if(sendError)setError(sendError.message);else{setMessages(prev=>prev.some(m=>m.id===data.id)?prev:[...prev,data as Message]);setBody("");await supabase.rpc("gista_chat_mark_read",{p_conversation_id:conversationId})}
  setSending(false);
 }
 async function updatePrefs(next:Partial<ConversationPrefs>){if(!userId)return;setBusy(true);const updated={...prefs,...next};const {error:e}=await supabase.from("chat_conversations").update({chat_theme:updated.chat_theme,wallpaper_url:updated.wallpaper_url,disappearing_seconds:updated.disappearing_seconds}).eq("id",conversationId);if(e)setError(e.message);else setPrefs(updated);setBusy(false)}
 async function uploadWallpaper(file:File){if(!userId)return;if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>10*1024*1024){setError("Choose a JPG, PNG or WebP image under 10 MB.");return}setBusy(true);const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const path=userId+"/"+conversationId+"-"+Date.now()+"."+ext;const {error:uploadError}=await supabase.storage.from("gista-chat-wallpapers").upload(path,file,{contentType:file.type,upsert:false});if(uploadError)setError(uploadError.message);else{const {data}=supabase.storage.from("gista-chat-wallpapers").getPublicUrl(path);await updatePrefs({chat_theme:"custom",wallpaper_url:data.publicUrl})}setBusy(false)}
 async function blockUser(){if(!userId||!other)return;setBusy(true);const {error:e}=await supabase.from("blocks").insert({blocker_id:userId,blocked_id:other.id});if(e&&e.code!=="23505")setError(e.message);else{await supabase.from("chat_members").delete().eq("conversation_id",conversationId).eq("user_id",userId);router.replace("/chat")}setBusy(false);setMenuOpen(false)}
 async function reportUser(){if(!userId||!other)return;const reason=window.prompt("Why are you reporting this account?");if(!reason?.trim())return;setBusy(true);const {error:e}=await supabase.from("reports").insert({reporter_id:userId,target_user_id:other.id,conversation_id:conversationId,reason:reason.trim(),details:"Reported from a private Gista conversation."});if(e)setError(e.message);else setError("Report submitted. Thank you for helping keep Gista safe.");setBusy(false);setMenuOpen(false)}
 async function deleteChat(){if(!userId||!window.confirm("Remove this conversation from your inbox? This will not delete it for the other person."))return;setBusy(true);const {error:e}=await supabase.from("chat_members").delete().eq("conversation_id",conversationId).eq("user_id",userId);if(e)setError(e.message);else router.replace("/chat");setBusy(false);setMenuOpen(false)}
 const title=other?.display_name??other?.username??"Conversation";
 const themeClass=prefs.chat_theme==="deep_blue"?styles.deepBlue:prefs.chat_theme==="custom"?styles.customWallpaper:styles.purpleGradient;
 return <main className={styles.page+" "+themeClass} style={prefs.chat_theme==="custom"&&prefs.wallpaper_url?{backgroundImage:"linear-gradient(rgba(10,8,14,.68),rgba(10,8,14,.68)),url("+JSON.stringify(prefs.wallpaper_url)+")"}:undefined}>
  <header className={styles.header}><button onClick={()=>router.push("/chat")} aria-label="Back to Chat"><ArrowLeft size={22}/></button><span className={styles.avatar}>{other?.avatar_url?<img src={other.avatar_url} alt=""/>:(title.slice(0,1).toUpperCase()||"G")}</span><div><strong>{title}</strong><small>{other?.username?"@"+other.username:"Private conversation"}</small></div><button className={styles.moreButton} onClick={()=>setMenuOpen(v=>!v)} aria-label="Conversation options"><MoreVertical size={22}/></button></header>
  {menuOpen&&<><button className={styles.menuBackdrop} aria-label="Close options" onClick={()=>setMenuOpen(false)}/><div className={styles.menu}><button onClick={()=>{setSettingsOpen(true);setMenuOpen(false)}}><Palette size={17}/> Chat background & timer</button><button onClick={()=>void reportUser()} disabled={busy}><ShieldAlert size={17}/> Report user</button><button onClick={()=>void blockUser()} disabled={busy}><Ban size={17}/> Block user</button><button className={styles.danger} onClick={()=>void deleteChat()} disabled={busy}><Trash2 size={17}/> Delete chat</button></div></>}
  <section className={styles.thread} aria-live="polite">
   {loading?<p className={styles.status}>Loading conversation…</p>:error&&!messages.length?<div className={styles.status}><MessageCircle size={30}/><p>{error}</p><Link href="/chat">Return to Chat</Link></div>:messages.length===0?<div className={styles.status}><MessageCircle size={32}/><strong>Your conversation starts here</strong><p>Say hello and start chatting.</p></div>:messages.map(message=><div key={message.id} className={styles.messageLine+(message.sender_id===userId?" "+styles.mine:"")}><div className={styles.bubble}>{message.body}<time>{new Date(message.created_at).toLocaleTimeString("en-NG",{hour:"numeric",minute:"2-digit"})}{message.sender_id===userId&&<span className={message.read_at?styles.receiptRead:styles.receipt}>{message.read_at?<CheckCheck size={14}/>:message.delivered_at?<CheckCheck size={14}/>:<Check size={14}/>}</span>}</time></div></div>)}
   {error&&messages.length>0&&<p className={styles.inlineError}>{error}</p>}<div ref={bottomRef}/>
  </section>
  <form className={styles.composer} onSubmit={send}><textarea value={body} onChange={e=>setBody(e.target.value)} placeholder="Write a message…" rows={1} maxLength={5000} disabled={!userId||loading}/><button type="submit" disabled={!body.trim()||sending||!userId||loading} aria-label="Send message"><Send size={19}/></button></form>
  {settingsOpen&&<div className={styles.settingsBackdrop} onClick={e=>{if(e.target===e.currentTarget)setSettingsOpen(false)}}><section className={styles.settings} role="dialog" aria-modal="true" aria-label="Chat settings"><header><h2>Chat settings</h2><button onClick={()=>setSettingsOpen(false)} aria-label="Close settings"><X size={21}/></button></header><h3>Chat background</h3><div className={styles.themeChoices}><button className={prefs.chat_theme==="purple_gradient"?styles.selectedTheme:""} onClick={()=>void updatePrefs({chat_theme:"purple_gradient",wallpaper_url:null})}><span className={styles.purpleSwatch}/><strong>Purple Gradient</strong><small>Gista default</small></button><button className={prefs.chat_theme==="deep_blue"?styles.selectedTheme:""} onClick={()=>void updatePrefs({chat_theme:"deep_blue",wallpaper_url:null})}><span className={styles.blueSwatch}/><strong>Deep Blue</strong><small>Calm and subtle</small></button></div><button className={styles.wallpaperButton} onClick={()=>fileRef.current?.click()} disabled={busy}><ImagePlus size={18}/> Choose an image for wallpaper</button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void uploadWallpaper(file);e.currentTarget.value=""}}/><h3 className={styles.timerHeading}><Clock3 size={17}/> Disappearing messages</h3><p className={styles.settingsHint}>New messages disappear after the selected time for both people.</p><select value={prefs.disappearing_seconds} onChange={e=>void updatePrefs({disappearing_seconds:Number(e.target.value)})} disabled={busy}><option value={0}>Off</option><option value={86400}>24 hours</option><option value={604800}>7 days</option><option value={2592000}>30 days</option></select>{busy&&<small className={styles.saving}>Saving…</small>}</section></div>}
 </main>;
}
