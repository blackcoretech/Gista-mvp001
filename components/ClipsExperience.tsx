"use client";
import Link from "next/link";
import {Clapperboard,Plus,Search} from "lucide-react";
import BottomNav from "@/components/BottomNav";
import s from "./ClipsExperience.module.css";
export default function ClipsExperience(){return <main className={s.page}><header className={s.header}><b>Clips</b><div><Link href="/search" aria-label="Search"><Search/></Link><Link className={s.createClip} href="/clips/create"><Plus size={18}/><span>Create Clip</span></Link></div></header><section className={s.empty}><div className={s.emptyIcon}><Clapperboard size={34}/></div><h1>No clips yet</h1><p>Be the first to share a moment. Your clips will appear here once people start posting.</p><Link href="/clips/create" className={s.emptyButton}><Plus size={18}/> Create your first clip</Link></section><BottomNav active="clips"/></main>}