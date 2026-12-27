"use client";

import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {useParams, useRouter} from "next/navigation";
import {ArrowLeft,Send,MessageCircle,Check,CheckCheck} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import styles from "./conversation.module.css";

type Profile={id:string;username:string|null;display_name:string|null;avatar_url:string|null};
type Message={id:string;conversation_id:string;sender_id:string;body:string;created_at:string;edited_at:string|null;deleted_at:string|null;delivered_at:string|null;read_at:string|null};

export default function ConversationPage(){
 const params=useParams<{id:string}>();const conversationId=params.id;const router=useRouter();
 const supabase=useMemo(()=>createClient(),[]);
 const [userId,setUserId]=useState<string|null>(null);const [other,setOther]=useState<Profile|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);const [body,setBody]=useState("");
 const [loading,setLoading]=useState(true);const [sending,setSending]=useState(false);const [error,setError]=useState("");
 const bottomRef=useRef<HTMLDivElement>(null);
 const load=useCallback(async(uid:string)=>{
  setError("");
  const {data:membership,error:memberError}=await supabase.from("chat_members").select("conversation_id").eq("conversation_id",conversationId).eq("user_id",uid).maybeSingle();
  if(memberError){setError(memberError.message);setLoading(false);return}
  if(!membership){setError("You don’t have access to this conversation.");setLoading(false);return}
  const [{data:members,error:membersError},{data:rows,error:messagesError}]=await Promise.all([
   supabase.from("chat_members").select("user_id").eq("conversation_id",conversationId),
   supabase.from("chat_messages").select("id,conversation_id,sender_id,body,created_at,edited_at,deleted_at,delivered_at,read_at").eq("conversation_id",conversationId).is("deleted_at",null).order("created_at",{ascending:true})
  ]);
  if(membersError||messagesError){setError(membersError?.message??messagesError?.message??"Could not load conversation.");setLoading(false);return}
  const otherId=(members??[]).find(m=>m.user_id!==uid)?.user_id;
  if(otherId){const {data:profile}=await supabase.from("profiles").select("id,username,display_name,avatar_url").eq("id",otherId).maybeSingle();setOther(profile??null)}
  else setOther(null);
  setMessages((rows??[]) as Message[]);
  await supabase.rpc("gista_chat_mark_delivered",{p_conversation_id:conversationId});\n  await supabase.rpc("gista_chat_mark_read",{p_conversation_id:conversationId});
  setLoading(false);
 },[conversationId,supabase]);
 useEffect(()=>{let alive=true;let channel:ReturnType<typeof supabase.channel>|null=null;
  supabase.auth.getUser().then(({data})=>{if(!alive)return;const uid=data.user?.id??null;setUserId(uid);if(!uid){setError("Please sign in to view this conversation.");setLoading(false);return}
   void load(uid);
   channel=supabase.channel("gista-conversation-"+conversationId).on("postgres_changes",{event:"*",schema:"public",table:"chat_messages",filter:"conversation_id=eq."+conversationId},()=>{void load(uid)}).subscribe();
  });
  return()=>{alive=false;if(channel)void supabase.removeChannel(channel)};
 },[conversationId,load,supabase]);
 useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"})},[messages]);
 async function send(e:React.FormEvent){e.preventDefault();const value=body.trim();if(!value||!userId||sending)return;setSending(true);setError("");
  const {data,error:sendError}=await supabase.from("chat_messages").insert({conversation_id:conversationId,sender_id:userId,body:value}).select("id,conversation_id,sender_id,body,created_at,edited_at,deleted_at,delivered_at,read_at").single();
  if(sendError)setError(sendError.message);else{setMessages(prev=>prev.some(m=>m.id===data.id)?prev:[...prev,data as Message]);setBody("");await supabase.rpc("gista_chat_mark_read",{p_conversation_id:conversationId})}
  setSending(false);
 }
 const title=other?.display_name??other?.username??"Conversation";
 return <main className={styles.page}>
  <header className={styles.header}><button onClick={()=>router.push("/chat")} aria-label="Back to Chat"><ArrowLeft size={22}/></button><span className={styles.avatar}>{other?.avatar_url?<img src={other.avatar_url} alt=""/>:(title.slice(0,1).toUpperCase()||"G")}</span><div><strong>{title}</strong><small>{other?.username?"@"+other.username:"Private conversation"}</small></div></header>
  <section className={styles.thread} aria-live="polite">
   {loading?<p className={styles.status}>Loading conversation…</p>:error&&!messages.length?<div className={styles.status}><MessageCircle size={30}/><p>{error}</p><Link href="/chat">Return to Chat</Link></div>:messages.length===0?<div className={styles.status}><MessageCircle size={32}/><strong>Your conversation starts here</strong><p>Say hello and start chatting.</p></div>:messages.map(message=><div key={message.id} className={styles.messageLine+(message.sender_id===userId?" "+styles.mine:"")}><div className={styles.bubble}>{message.body}<time>{new Date(message.created_at).toLocaleTimeString("en-NG",{hour:"numeric",minute:"2-digit"})}{message.sender_id===userId&&<span className={message.read_at?styles.receiptRead:styles.receipt}>{message.read_at?<CheckCheck size={14}/>:message.delivered_at?<CheckCheck size={14}/>:<Check size={14}/>}</span>}</time></div></div>)}
   {error&&messages.length>0&&<p className={styles.inlineError}>{error}</p>}<div ref={bottomRef}/>
  </section>
  <form className={styles.composer} onSubmit={send}><textarea value={body} onChange={e=>setBody(e.target.value)} placeholder="Write a message…" rows={1} maxLength={5000} disabled={!userId||loading}/><button type="submit" disabled={!body.trim()||sending||!userId||loading} aria-label="Send message"><Send size={19}/></button></form>
 </main>;
}
