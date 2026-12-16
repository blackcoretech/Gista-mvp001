import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createServerSupabaseClient();

  // Support the recommended PKCE email template, which sends token_hash/type.
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      return NextResponse.redirect(
        new URL("/auth?mode=login&error=verification_failed", request.url)
      );
    }

    // Email confirmation is complete. End this temporary session so the
    // person lands on the login screen as requested, rather than being
    // silently signed in.
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL("/auth?mode=login&verified=1", request.url)
    );
  }

  // Also support the existing Supabase ConfirmationURL flow. Supabase's
  // /auth/v1/verify endpoint validates that link before redirecting here.
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        new URL("/auth?mode=login&error=verification_failed", request.url)
      );
    }
    await supabase.auth.signOut({ scope: "local" });
  }

  // With the existing ConfirmationURL template, Supabase completes the
  // verification before redirecting to this URL, so no token is forwarded.
  // Login still enforces Supabase's email-confirmation requirement.
  return NextResponse.redirect(
    new URL("/auth?mode=login&verified=1", request.url)
  );
}
