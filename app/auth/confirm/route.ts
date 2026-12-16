import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function sendWelcomeEmail(email: string | undefined) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!email || !apiKey) {
    console.error("Gista welcome email not sent: recipient or RESEND_API_KEY is missing.");
    return;
  }

  const from = process.env.GISTA_WELCOME_EMAIL_FROM || "Gista <no-reply@mail.mygista.com>";
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;color:#24202b;line-height:1.6;max-width:560px;margin:0 auto;padding:24px">
      <p style="margin:0 0 20px"><img src="https://mygista.com/gista-icon.PNG" alt="Gista" width="52" height="52" style="display:block" /></p>
      <h1 style="font-size:24px;margin:0 0 16px">Welcome aboard Gista!</h1>
      <p>Your email is verified, and we're glad to have you here.</p>
      <p><strong>Gista is built for our everyday conversation.</strong> It's a place to express yourself, share what is on your mind, and take part in conversations.</p>
      <p><strong>Share</strong> your thoughts, photos and voice posts.</p>
      <p><strong>Talk</strong> through comments, replies and voice comments.</p>
      <p><strong>Discover</strong> conversations, follow people and find new perspectives.</p>
      <p>You can like, repost and save posts, stay up to date with notifications, and express yourself through anonymous posting where that feature is available.</p>
      <p>Your journey starts with a conversation. Open Gista and join in.</p>
      <p style="margin-top:28px"><a href="https://mygista.com" style="display:inline-block;background:#8e19f3;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Open Gista</a></p>
      <p style="margin-top:28px">Welcome to the conversation,<br />The Gista Team</p>
    </div>
  `;
  const text = [
    "Welcome aboard Gista!",
    "",
    "Your email is verified, and we're glad to have you here.",
    "",
    "Gista is built for our everyday conversation. It's a place to express yourself, share what is on your mind, and take part in conversations.",
    "",
    "Share your thoughts, photos and voice posts.",
    "Talk through comments, replies and voice comments.",
    "Discover conversations, follow people and find new perspectives.",
    "Like, repost and save posts, stay up to date with notifications, and express yourself through anonymous posting where that feature is available.",
    "",
    "Your journey starts with a conversation. Open Gista and join in: https://mygista.com",
    "",
    "Welcome to the conversation,",
    "The Gista Team",
  ].join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Welcome aboard Gista!",
      html,
      text,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    console.error("Gista welcome email provider request failed:", response.status, details);
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createServerSupabaseClient();

  // Support the recommended PKCE email template, which sends token_hash/type.
  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      return NextResponse.redirect(
        new URL("/auth?mode=login&error=verification_failed", request.url)
      );
    }

    // Send the onboarding email only after Supabase has verified the address.
    await sendWelcomeEmail(data.user?.email);
    // End this temporary session so the person lands on the login screen,
    // rather than being silently signed in.
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL("/auth?mode=login&verified=1", request.url)
    );
  }

  // Also support the existing Supabase ConfirmationURL flow. Supabase's
  // /auth/v1/verify endpoint validates that link before redirecting here.
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        new URL("/auth?mode=login&error=verification_failed", request.url)
      );
    }
    // The code exchange succeeded, so the email address is now verified.
    await sendWelcomeEmail(data.session?.user?.email);
    await supabase.auth.signOut({ scope: "local" });
  }

  // With the existing ConfirmationURL template, Supabase completes the
  // verification before redirecting to this URL, so no token is forwarded.
  // Login still enforces Supabase's email-confirmation requirement.
  return NextResponse.redirect(
    new URL("/auth?mode=login&verified=1", request.url)
  );
}
