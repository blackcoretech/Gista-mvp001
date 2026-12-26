"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowLeft,Camera,ImagePlus,FolderOpen,Upload,Video,Trash2} from "lucide-react";
import BottomNav from "@/components/BottomNav";
export default function CreateClipPage(){
 const [file,setFile]=useState<File|null>(null),[url,setUrl]=useState(""),[caption,setCaption]=useState(""),[error,setError]=useState("");
 const cameraInput=useRef<HTMLInputElement>(null),photoInput=useRef<HTMLInputElement>(null),fileInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!file){setUrl("");return}const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u)},[file]);
 function choose(f:File|null){setError("");if(!f)return;if(!f.type.startsWith("video/")){setError("Choose a video file.");return}const video=document.createElement("video");const u=URL.createObjectURL(f);video.preload="metadata";video.onloadedmetadata=()=>{URL.revokeObjectURL(u);if(Number.isFinite(video.duration)&&video.duration>120){setError("Clips can be up to 2 minutes. Choose a shorter video.");setFile(null);return}setFile(f)};video.onerror=()=>{URL.revokeObjectURL(u);setFile(f)};video.src=u;}
 const optionStyle={width:"100%",minHeight:66,padding:"12px 14px",border:"1px solid #8b70ad33",borderRadius:15,background:"var(--background,#fff)",color:"inherit",display:"flex",alignItems:"center",gap:13,textAlign:"left" as const};
 const iconStyle={width:42,height:42,borderRadius:13,background:"#7022d91a",color:"#7022d9",display:"grid",placeItems:"center" as const,flex:"0 0 auto"};
 return <main style={{maxWidth:680,margin:"0 auto",minHeight:"100dvh",padding:"0 18px 110px",color:"var(--foreground,#171321)"}}>
 <header style={{height:60,display:"flex",alignItems:"center",gap:14,borderBottom:"1px solid #8b70ad22"}}><Link href="/clips" aria-label="Back to Clips" style={{color:"inherit"}}><ArrowLeft/></Link><strong style={{fontSize:20}}>Create Clip</strong></header>
 <section style={{paddingTop:22}}>
 <input ref={cameraInput} type="file" accept="video/*" capture="environment" hidden onChange={e=>choose(e.target.files?.[0]??null)}/>
 <input ref={photoInput} type="file" accept="video/*" hidden onChange={e=>choose(e.target.files?.[0]??null)}/>
 <input ref={fileInput} type="file" accept="video/*" hidden onChange={e=>choose(e.target.files?.[0]??null)}/>
 {url?<><video src={url} controls playsInline style={{width:"100%",maxHeight:440,background:"#171321",borderRadius:18}}/><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:10}}><span style={{fontSize:12,color:"#81778e",overflowWrap:"anywhere"}}>{file?.name}</span><button onClick={()=>{setFile(null);setError("")}} style={{border:0,background:"none",color:"#7022d9",display:"flex",alignItems:"center",gap:5}}><Trash2 size={16}/> Remove</button></div></>:<><div style={{marginBottom:14}}><b style={{fontSize:16}}>Add your video</b><p style={{fontSize:13,color:"#81778e",margin:"5px 0 0"}}>Record a new clip or choose a video you already have.</p></div><div style={{display:"grid",gap:10}}>
 <button onClick={()=>cameraInput.current?.click()} style={optionStyle}><span style={iconStyle}><Camera size={22}/></span><span><b style={{display:"block",fontSize:14}}>Record with camera</b><small style={{color:"#81778e"}}>Capture a new video clip</small></span></button>
 <button onClick={()=>photoInput.current?.click()} style={optionStyle}><span style={iconStyle}><ImagePlus size={22}/></span><span><b style={{display:"block",fontSize:14}}>Upload from Photos</b><small style={{color:"#81778e"}}>Choose a video from your camera roll</small></span></button>
 <button onClick={()=>fileInput.current?.click()} style={optionStyle}><span style={iconStyle}><FolderOpen size={22}/></span><span><b style={{display:"block",fontSize:14}}>Browse files</b><small style={{color:"#81778e"}}>Select a video from your device files</small></span></button>
 </div></>}
 <label style={{display:"block",fontWeight:700,marginTop:22,marginBottom:8}}>Caption</label><textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={500} placeholder="Say something about your clip…" style={{boxSizing:"border-box",width:"100%",minHeight:100,padding:14,borderRadius:14,border:"1px solid #8b70ad44",background:"var(--background,#fff)",color:"inherit",font:"inherit",resize:"vertical"}}/>
 <p style={{fontSize:12,color:"#81778e",lineHeight:1.5}}>Videos can be up to 2 minutes. Clip publishing is not connected yet, so this preview will not upload or publish your video.</p>{error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}
 <button disabled style={{width:"100%",padding:14,border:0,borderRadius:14,background:"#7022d9",color:"white",fontWeight:750,opacity:.5,display:"flex",justifyContent:"center",alignItems:"center",gap:8}}><Upload size={18}/> Publish Clip (coming soon)</button>
 </section><BottomNav active="none"/></main>
}