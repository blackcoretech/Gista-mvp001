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
    <!doctype html>
    <html lang="en">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting"></head>
      <body style="margin:0;padding:0;background:#f5efff;font-family:Arial,Helvetica,sans-serif;color:#21172d;">
        <div style="display:none;font-size:1px;color:#f5efff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">Your email is verified. Welcome to the conversations happening on Gista.</div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f5efff;">
          <tr><td align="center" style="padding:36px 16px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;">
              <tr><td align="center" style="padding:34px 28px 20px;">
                <img src="https://mygista.com/gista-icon.PNG" width="68" height="68" alt="Gista" style="display:block;width:68px;height:68px;border:0;">
                <p style="margin:14px 0 0;color:#8e19f3;font-size:18px;font-weight:700;">Gista</p>
              </td></tr>
              <tr><td align="center" style="padding:6px 32px 0;">
                <h1 style="margin:0;color:#21172d;font-size:28px;line-height:1.25;">Welcome aboard!</h1>
                <p style="margin:14px 0 0;color:#655b70;font-size:16px;line-height:1.7;">Your email is verified, and we're glad you're here.</p>
                <p style="margin:12px 0 0;color:#655b70;font-size:15px;line-height:1.7;"><strong style="color:#21172d;">Gista is built for our everyday conversation.</strong> It's a place to express yourself, share what's on your mind, and take part in conversations.</p>
              </td></tr>
              <tr><td style="padding:26px 32px 8px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr><td width="42" valign="top" style="padding:0 12px 18px 0;"><div style="width:34px;height:34px;line-height:34px;text-align:center;background:#f1e4ff;border-radius:10px;color:#8e19f3;font-size:17px;font-weight:700;">1</div></td><td valign="top" style="padding:0 0 18px;"><p style="margin:0;color:#21172d;font-size:15px;font-weight:700;">Share</p><p style="margin:4px 0 0;color:#655b70;font-size:14px;line-height:1.6;">Post your thoughts, photos and voice notes.</p></td></tr>
                  <tr><td width="42" valign="top" style="padding:0 12px 18px 0;"><div style="width:34px;height:34px;line-height:34px;text-align:center;background:#f1e4ff;border-radius:10px;color:#8e19f3;font-size:17px;font-weight:700;">2</div></td><td valign="top" style="padding:0 0 18px;"><p style="margin:0;color:#21172d;font-size:15px;font-weight:700;">Talk</p><p style="margin:4px 0 0;color:#655b70;font-size:14px;line-height:1.6;">Join in through comments, replies and voice comments.</p></td></tr>
                  <tr><td width="42" valign="top" style="padding:0 12px 4px 0;"><div style="width:34px;height:34px;line-height:34px;text-align:center;background:#f1e4ff;border-radius:10px;color:#8e19f3;font-size:17px;font-weight:700;">3</div></td><td valign="top" style="padding:0 0 4px;"><p style="margin:0;color:#21172d;font-size:15px;font-weight:700;">Discover</p><p style="margin:4px 0 0;color:#655b70;font-size:14px;line-height:1.6;">Find conversations, follow people and explore new perspectives.</p></td></tr>
                </table>
              </td></tr>
              <tr><td align="center" style="padding:24px 32px 10px;">
                <p style="margin:0;color:#655b70;font-size:14px;line-height:1.7;">You can also like, repost and save posts, receive notifications, and use anonymous posting where available.</p>
                <p style="margin:18px 0 0;color:#21172d;font-size:15px;font-weight:700;">Your journey starts with a conversation.</p>
              </td></tr>
              <tr><td align="center" style="padding:24px 28px 28px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#8e19f3" style="border-radius:10px;"><a href="https://mygista.com" style="display:inline-block;padding:15px 34px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;border-radius:10px;">Open Gista</a></td></tr></table>
              </td></tr>
              <tr><td style="padding:22px 32px 30px;border-top:1px solid #eee8f5;">
                <p style="margin:0;color:#655b70;font-size:14px;line-height:1.7;">Welcome to the conversation,<br><strong style="color:#21172d;">The Gista Team</strong></p>
                <p style="margin:14px 0 0;color:#8b8294;font-size:12px;"><a href="https://mygista.com" style="color:#8e19f3;text-decoration:none;">mygista.com</a></p>
              </td></tr>
            </table>
            <p style="margin:18px 0 0;color:#958ba0;font-size:11px;line-height:1.5;">Share · Talk · Discover · Talk again</p>
          </td></tr>
        </table>
      </body>
    </html>
  `;
  const text = [
    "Welcome aboard Gista!",
    "",
    "Your email is verified, and we're glad you're here.",
    "",
    "Gista is built for our everyday conversation. It's a place to express yourself, share what's on your mind, and take part in conversations.",
    "",
    "SHARE — Post your thoughts, photos and voice notes.",
    "TALK — Join in through comments, replies and voice comments.",
    "DISCOVER — Find conversations, follow people and explore new perspectives.",
    "",
    "You can also like, repost and save posts, receive notifications, and use anonymous posting where available.",
    "",
    "Your journey starts with a conversation. Open Gista: https://mygista.com",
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

    await sendWelcomeEmail(data.user?.email);
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL("/auth?mode=login&verified=1", request.url)
    );
  }

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(
        new URL("/auth?mode=login&error=verification_failed", request.url)
      );
    }
    await sendWelcomeEmail(data.session?.user?.email);
    await supabase.auth.signOut({ scope: "local" });
  }

  return NextResponse.redirect(
    new URL("/auth?mode=login&verified=1", request.url)
  );
}
