"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {Upload as TusUpload} from "tus-js-client";
import {ArrowLeft,Camera,ImagePlus,Upload,Trash2} from "lucide-react";
import BottomNav from "@/components/BottomNav";
import {createClient} from "@/lib/supabase/client";
export default function CreateClipPage(){
 const router=useRouter();
 const [file,setFile]=useState<File|null>(null),[url,setUrl]=useState(""),[caption,setCaption]=useState(""),[error,setError]=useState(""),[uploading,setUploading]=useState(false),[progress,setProgress]=useState(0),[previewAspectRatio,setPreviewAspectRatio]=useState("9 / 16");
 const cameraInput=useRef<HTMLInputElement>(null),videoInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!file){setUrl("");return}const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u)},[file]);
 function choose(f:File|null){setError("");setProgress(0);if(!f)return;if(!f.type.startsWith("video/")){setError("Choose a video file.");return}if(f.size>50*1024*1024){setError("This video is larger than the current 50 MB upload limit. Choose a smaller video.");return}const video=document.createElement("video");const u=URL.createObjectURL(f);video.preload="metadata";video.onloadedmetadata=()=>{URL.revokeObjectURL(u);if(Number.isFinite(video.duration)&&video.duration>120){setError("Clips can be up to 2 minutes. Choose a shorter video.");setFile(null);return}if(video.videoWidth>0&&video.videoHeight>0)setPreviewAspectRatio(`${video.videoWidth} / ${video.videoHeight}`);setFile(f)};video.onerror=()=>{URL.revokeObjectURL(u);setFile(f)};video.src=u;}
 async function uploadClip(){
  if(!file||uploading)return;
  setError("");setUploading(true);setProgress(0);
  try{
   const supabase=createClient();
   const {data:{session},error:authError}=await supabase.auth.getSession();
   if(authError)throw authError;
   if(!session?.user||!session.access_token)throw new Error("Your session has expired. Sign in again, then retry.");
   const ext=(file.name.split(".").pop()||"mp4").toLowerCase().replace(/[^a-z0-9]/g,"")||"mp4";
   const path=session.user.id+"/"+crypto.randomUUID()+"."+ext;
   await new Promise<void>((resolve,reject)=>{
    const upload=new TusUpload(file,{
     endpoint:"https://iybotqclrpclbyakesbr.storage.supabase.co/storage/v1/upload/resumable",
     retryDelays:[0,3000,5000,10000,20000],
     headers:{authorization:"Bearer "+session.access_token,apikey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??""},
     uploadDataDuringCreation:true,removeFingerprintOnSuccess:true,chunkSize:6*1024*1024,
     metadata:{bucketName:"gista-clips",objectName:path,contentType:file.type||"video/mp4",cacheControl:"3600"},
     onError:e=>reject(e),onProgress:(sent,total)=>setProgress(Math.min(100,Math.round(sent/total*100))),onSuccess:()=>resolve()
    });upload.start();
   });
   const {error:insertError}=await supabase.from("clips").insert({user_id:session.user.id,storage_path:path,caption:caption.trim(),status:"published"});
   if(insertError){await supabase.storage.from("gista-clips").remove([path]);throw insertError;}
   router.replace("/clips");
   router.refresh();
  }catch(e){const message=e instanceof Error?e.message:String(e);setError("Could not publish your clip: "+message+". Please try again.");}
  finally{setUploading(false);}
 }
 const optionStyle={width:"100%",minHeight:66,padding:"12px 14px",border:"1px solid #8b70ad33",borderRadius:15,background:"var(--background,#fff)",color:"inherit",display:"flex",alignItems:"center",gap:13,textAlign:"left" as const};
 const iconStyle={width:42,height:42,borderRadius:13,background:"#7022d91a",color:"#7022d9",display:"grid",placeItems:"center" as const,flex:"0 0 auto"};
 return <main className="clip-create-page" style={{maxWidth:680,margin:"0 auto",minHeight:"100dvh",padding:"env(safe-area-inset-top) 18px 110px",color:"var(--foreground,#171321)"}}>
 <header style={{height:60,display:"flex",alignItems:"center",gap:14,borderBottom:"1px solid #8b70ad22"}}><Link href="/clips" aria-label="Back to Clips" style={{color:"inherit"}}><ArrowLeft/></Link><strong style={{fontSize:20}}>Create Clip</strong></header>
 <section style={{paddingTop:22}}>
 <input ref={cameraInput} type="file" accept="video/*" capture="environment" hidden onChange={e=>choose(e.target.files?.[0]??null)}/>
 <input ref={videoInput} type="file" accept="video/*" hidden onChange={e=>{choose(e.target.files?.[0]??null);e.currentTarget.value="";}}/>
 {url?<><div className="clip-upload-preview" style={{width:"100%",maxHeight:"min(54dvh, 460px)",aspectRatio:previewAspectRatio,background:"#100d14",borderRadius:18,overflow:"hidden",display:"grid",placeItems:"center"}}><video src={url} controls playsInline preload="metadata" style={{width:"100%",height:"100%",maxHeight:"min(54dvh, 460px)",objectFit:"contain",background:"#100d14"}}/></div><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:10}}><span style={{fontSize:12,color:"#81778e",overflowWrap:"anywhere"}}>{file?.name}</span><button onClick={()=>{setFile(null);setError("");setProgress(0);setPreviewAspectRatio("9 / 16")}} disabled={uploading} style={{border:0,background:"none",color:"#7022d9",display:"flex",alignItems:"center",gap:5}}><Trash2 size={16}/> Remove</button></div></>:<><div style={{marginBottom:14}}><b style={{fontSize:16}}>Add your video</b><p style={{fontSize:13,color:"#81778e",margin:"5px 0 0"}}>Record a new clip or choose a video you already have.</p></div><div style={{display:"grid",gap:10}}>
 <button className="clip-picker-option" onClick={()=>cameraInput.current?.click()} style={optionStyle}><span style={iconStyle}><Camera size={22}/></span><span><b style={{display:"block",fontSize:14}}>Record with camera</b><small style={{color:"#81778e"}}>Capture a new video clip</small></span></button>
 <button className="clip-picker-option" onClick={()=>videoInput.current?.click()} style={optionStyle}><span style={iconStyle}><ImagePlus size={22}/></span><span><b style={{display:"block",fontSize:14}}>Choose video</b><small style={{color:"#81778e"}}>Select a video from Photos or Files</small></span></button>
 </div></>}
 <label style={{display:"block",fontWeight:700,marginTop:22,marginBottom:8}}>Caption</label><textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={500} placeholder="Say something about your clip…" style={{boxSizing:"border-box",width:"100%",minHeight:100,padding:14,borderRadius:14,border:"1px solid #8b70ad44",background:"var(--background,#fff)",color:"inherit",font:"inherit",resize:"vertical"}}/>
 <p style={{fontSize:12,color:"#81778e",lineHeight:1.5}}>Videos can be up to 2 minutes and 50 MB on the current storage plan. Once uploaded, your clip will be published and you’ll be taken to the Clips feed.</p>
 {error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}
 {uploading&&<div role="status" aria-live="polite" style={{margin:"12px 0",fontSize:13,color:"#81778e"}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}><span>Uploading and publishing</span><b>{progress}%</b></div><div style={{height:7,background:"#8b70ad33",borderRadius:99,overflow:"hidden"}}><div style={{height:"100%",width:progress+"%",background:"#7022d9",transition:"width .2s"}}/></div></div>}
 <button onClick={uploadClip} disabled={!file||uploading} style={{width:"100%",padding:14,border:0,borderRadius:14,background:"#7022d9",color:"white",fontWeight:750,opacity:(!file||uploading)?0.55:1,display:"flex",justifyContent:"center",alignItems:"center",gap:8}}><Upload size={18}/>{uploading?"Uploading… "+progress+"%":"Publish Clip"}</button>
 </section><BottomNav active="none"/></main>
}