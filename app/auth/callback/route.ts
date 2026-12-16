import { type EmailOtpType } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { safeInternalPath } from "@/lib/safe-redirect";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = safeInternalPath(url.searchParams.get("next"), "/auth/reset-password");
  const destination = new URL(next, url.origin);

  // Use one redirect response for both verification methods so Supabase's
  // recovery-session cookies are attached to the response sent to the browser.
  const response = NextResponse.redirect(destination);
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });

    if (error) {
      const failed = new URL("/auth/forgot-password", url.origin);
      failed.searchParams.set("error", "recovery_link_invalid");
      return NextResponse.redirect(failed);
    }
    return response;
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const failed = new URL("/auth/forgot-password", url.origin);
      failed.searchParams.set("error", "recovery_link_invalid");
      return NextResponse.redirect(failed);
    }
    return response;
  }

  const failed = new URL("/auth/forgot-password", url.origin);
  failed.searchParams.set("error", "recovery_link_incomplete");
  return NextResponse.redirect(failed);
}
