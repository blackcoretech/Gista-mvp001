"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function SavedPageRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/profile?tab=reposts"); }, [router]);
  return <main className="content"><p>Opening Reposts…</p></main>;
}
