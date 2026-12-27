"use client";

import {useCallback,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {ArrowLeft,Search,Plus,MessageCircle,Users,Check, X,Clock3,Send,ChevronRight} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
import BottomNav from "@/components/BottomNav";
import styles from "./chat.module.css";

type Profile={id:string;username:string|null;display_name:string|null;avatar_url:string|null;bio?:string|null};
type RequestRow={id:string;sender_id:string;recipient_id:string;message:string;status:string;created_at:string;sender?:Profile|null};
type ConversationRow={id:string;type:"direct"|"group";title:string|null;last_message_at:string;created_at:string};
type ChatItem={conversation:ConversationRow;other:Profile|null;lastMessage:string;unread:boolean};

export default function ChatPage(){
 const supabase=useMemo(()=>createClient(),[]);
 const router=useRouter();
 const [userId,setUserId]=useState<string|null>(null);
 const [tab,setTab]=useState<"messages"|"requests">("messages");
 const [items,setItems]=useState<ChatItem[]>([]);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [searchOpen,setSearchOpen]=useState(false);
 const [query,setQuery]=useState("");
 const [people,setPeople]=useState<Profile[]>([]);
 const [searching,setSearching]=useState(false);
 const [sending,setSending]=useState<string|null>(null);
 const [notice,setNotice]=useState("");

 const load=useCallback(async(id:string)=>{
  setLoading(true);setError("");
  const {data:members,error:memberError}=await supabase.from("chat_members").select("conversation_id,last_read_at").eq("user_id",id);
  if(memberError){setError(memberError.message);setLoading(false);return;}
  const ids=(members??[]).map(row=>row.conversation_id);
  if(ids.length) await Promise.all(ids.map(conversationId=>supabase.rpc("gista_chat_mark_delivered",{p_conversation_id:conversationId})));
  if(ids.length){
   const [{data:conversations,error:conversationError},{data:allMembers},{data:messages}]=await Promise.all([
    supabase.from("chat_conversations").select("id,type,title,last_message_at,created_at").in("id",ids).order("last_message_at",{ascending:false}),
    supabase.from("chat_members").select("conversation_id,user_id,last_read_at").in("conversation_id",ids),
    supabase.from("chat_messages").select("id,conversation_id,sender_id,body,created_at").in("conversation_id",ids).is("deleted_at",null).order("created_at",{ascending:false})
   ]);
   if(conversationError){setError(conversationError.message);setLoading(false);return;}
   const otherIds=[...new Set((allMembers??[]).filter(m=>m.user_id!==id).map(m=>m.user_id))];
   const {data:profiles}=otherIds.length?await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id",otherIds):{data:[] as Profile[]};
   const profileMap=new Map((profiles??[]).map(p=>[p.id,p]));
   const latest=new Map<string,any>();for(const message of messages??[])if(!latest.has(message.conversation_id))latest.set(message.conversation_id,message);
   const memberMap=new Map<string,any>();for(const m of allMembers??[])if(m.user_id!==id)memberMap.set(m.conversation_id,m);
   setItems((conversations??[]).map(c=>{const other=memberMap.get(c.id);const last=latest.get(c.id);return {conversation:c as ConversationRow,other:other?profileMap.get(other.user_id)??null:null,lastMessage:last?.body??"Start the conversation",unread:Boolean(last&&last.sender_id!==id&&(!members?.find(m=>m.conversation_id===c.id)?.last_read_at||new Date(last.created_at)>new Date(members?.find(m=>m.conversation_id===c.id)?.last_read_at??0)))}}));
  }else setItems([]);
  const {data:req,error:reqError}=await supabase.from("chat_message_requests").select("id,sender_id,recipient_id,message,status,created_at").eq("recipient_id",id).eq("status","pending").order("created_at",{ascending:false});
  if(reqError){setError(reqError.message);setRequests([])}else{
   const senderIds=[...new Set((req??[]).map(r=>r.sender_id))];
   const {data:senders}=senderIds.length?await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id",senderIds):{data:[] as Profile[]};
   const map=new Map((senders??[]).map(p=>[p.id,p]));
   setRequests((req??[]).map(r=>({...r,sender:map.get(r.sender_id)??null})));
  }
  setLoading(false);
 },[supabase]);

 useEffect(()=>{let active=true;let channel:ReturnType<typeof supabase.channel>|null=null;
  supabase.auth.getUser().then(({data})=>{if(!active)return;const id=data.user?.id??null;setUserId(id);if(!id){setLoading(false);return}void load(id);channel=supabase.channel("gista-chat-home-"+id).on("postgres_changes",{event:"*",schema:"public",table:"chat_messages"},()=>void load(id)).on("postgres_changes",{event:"*",schema:"public",table:"chat_message_requests",filter:"recipient_id=eq."+id},()=>void load(id)).on("postgres_changes",{event:"*",schema:"public",table:"chat_message_requests",filter:"sender_id=eq."+id},()=>void load(id)).subscribe();});
  return()=>{active=false;if(channel)void supabase.removeChannel(channel)};
 },[load,supabase]);

 useEffect(()=>{if(!searchOpen)return;let active=true;const timer=setTimeout(async()=>{const term=query.trim();if(!term){setPeople([]);setSearching(false);return}setSearching(true);const pattern="%"+term+"%";const {data}=await supabase.from("profiles").select("id,username,display_name,avatar_url,bio").or("username.ilike."+pattern+",display_name.ilike."+pattern).neq("id",userId??"").limit(20);if(active)setPeople((data??[]) as Profile[]);setSearching(false)},250);return()=>{active=false;clearTimeout(timer)}},[query,searchOpen,supabase,userId]);

 async function sendRequest(person:Profile){if(!userId)return;setSending(person.id);setNotice("");const {error:e}=await supabase.from("chat_message_requests").insert({sender_id:userId,recipient_id:person.id,message:"",status:"pending"});if(e)setNotice(e.code==="23505"?"You already have a pending request to this person.":e.message);else{setNotice("Message request sent.");setSearchOpen(false);setQuery("")}setSending(null)}
 async function respond(req:RequestRow,accept:boolean){if(!userId)return;setSending(req.id);setNotice("");if(!accept){const {error:e}=await supabase.from("chat_message_requests").update({status:"declined",responded_at:new Date().toISOString()}).eq("id",req.id);if(e)setNotice(e.message);else await load(userId);setSending(null);return}
  const {data:conversation,error:e}=await supabase.from("chat_conversations").insert({type:"direct",created_by:userId}).select("id,type,title,last_message_at,created_at").single();
  if(e||!conversation){setNotice(e?.message??"Could not create conversation.");setSending(null);return}
  const {error:updateError}=await supabase.from("chat_message_requests").update({status:"accepted",responded_at:new Date().toISOString(),conversation_id:conversation.id}).eq("id",req.id);
  if(updateError){setNotice(updateError.message);setSending(null);return}
  const {error:memberError}=await supabase.from("chat_members").insert([{conversation_id:conversation.id,user_id:userId,role:"owner"},{conversation_id:conversation.id,user_id:req.sender_id,role:"member"}]);
  if(memberError){setNotice(memberError.message);setSending(null);return}
  if(req.message.trim())await supabase.from("chat_messages").insert({conversation_id:conversation.id,sender_id:req.sender_id,body:req.message});
  await load(userId);setTab("messages");setSending(null);router.push("/chat/"+conversation.id);
 }
 const unreadRequests=requests.length;
 return <main className={styles.page}>
  <section className={styles.shell}>
   <header className={styles.header}><Link href="/" aria-label="Back to Home"><ArrowLeft size={21}/></Link><h1>Chat</h1><button type="button" onClick={()=>{setSearchOpen(true);setNotice("")}} aria-label="Start a chat"><Plus size={25}/></button></header>
   <div className={styles.intro}><div><h2>Your conversations</h2><p>Stay connected on Gista.</p></div><button type="button" className={styles.findButton} onClick={()=>setSearchOpen(true)}><Search size={18}/> New chat</button></div>
   <div className={styles.tabs}><button className={tab==="messages"?styles.activeTab:""} onClick={()=>setTab("messages")}>Messages</button><button className={tab==="requests"?styles.activeTab:""} onClick={()=>setTab("requests")}>Requests {unreadRequests>0&&<span>{unreadRequests}</span>}</button></div>
   {notice&&<p className={styles.notice} role="status">{notice}</p>}
   {!userId?<div className={styles.empty}><MessageCircle size={34}/><h3>Sign in to use Chat</h3><p>Your private conversations will be waiting here.</p><Link href="/auth">Sign in</Link></div>:loading?<div className={styles.loading}><i/><i/><i/></div>:error?<div className={styles.empty}><p>{error}</p><button onClick={()=>userId&&void load(userId)}>Try again</button></div>:tab==="messages"?items.length===0?<div className={styles.empty}><div className={styles.emptyIcon}><MessageCircle size={30}/></div><h3>Your inbox starts here</h3><p>Find someone on Gista and send a message request. Once they accept, your conversation will appear here.</p><button onClick={()=>setSearchOpen(true)}><Plus size={17}/> Start a conversation</button></div>:<div className={styles.list}>{items.map(item=><Link key={item.conversation.id} href={"/chat/"+item.conversation.id} className={styles.row}><span className={styles.avatar}>{item.other?.avatar_url?<img src={item.other.avatar_url} alt=""/>:(item.other?.display_name??item.conversation.title??"G").slice(0,1).toUpperCase()}</span><span className={styles.rowText}><strong>{item.conversation.type==="group"?item.conversation.title??"Group chat":item.other?.display_name??item.other?.username??"Gista user"}</strong><small>{item.lastMessage}</small></span><span className={styles.rowMeta}>{item.unread&&<i/>}<small>{new Date(item.conversation.last_message_at).toLocaleDateString("en-GB",{day:"numeric",month:"short"})}</small><ChevronRight size={16}/></span></Link>)}</div>:requests.length===0?<div className={styles.empty}><div className={styles.emptyIcon}><Users size={30}/></div><h3>No message requests</h3><p>When someone wants to start a private conversation, their request will appear here.</p></div>:<div className={styles.list}>{requests.map(req=><article key={req.id} className={styles.requestRow}><span className={styles.avatar}>{req.sender?.avatar_url?<img src={req.sender.avatar_url} alt=""/>:(req.sender?.display_name??"G").slice(0,1).toUpperCase()}</span><div className={styles.requestText}><strong>{req.sender?.display_name??req.sender?.username??"Gista user"}</strong><small>@{req.sender?.username??"user"} · wants to connect</small>{req.message&&<p>{req.message}</p>}<div className={styles.requestActions}><button disabled={sending===req.id} onClick={()=>void respond(req,true)}><Check size={16}/> Accept</button><button disabled={sending===req.id} onClick={()=>void respond(req,false)}><X size={16}/> Decline</button></div></div><Clock3 size={16} className={styles.clock}/></article>)}</div>}
  </section>
  {searchOpen&&<div className={styles.overlay} onClick={e=>{if(e.target===e.currentTarget)setSearchOpen(false)}}><section className={styles.searchSheet} role="dialog" aria-modal="true" aria-label="Start a conversation"><header><h2>New chat</h2><button onClick={()=>setSearchOpen(false)} aria-label="Close">×</button></header><label className={styles.searchInput}><Search size={18}/><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search people by name or username"/></label><div className={styles.people}>{searching?<p>Searching…</p>:people.length===0?<p>{query.trim()?"No people found.":"Find someone on Gista to start a conversation."}</p>:people.map(person=><div className={styles.person} key={person.id}><span className={styles.avatar}>{person.avatar_url?<img src={person.avatar_url} alt=""/>:(person.display_name??"G").slice(0,1).toUpperCase()}</span><span><strong>{person.display_name??person.username??"Gista user"}</strong><small>@{person.username??"user"}</small></span><button disabled={sending===person.id} onClick={()=>void sendRequest(person)}>{sending===person.id?"Sending…":"Message"}</button></div>)}</div></section></div>}
  <BottomNav active="chat"/>
 </main>;
}
