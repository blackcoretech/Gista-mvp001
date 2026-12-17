import { NextResponse } from "next/server";

export const runtime = "nodejs";

type NotificationPayload = {
  notification_id: string;
  recipient_email: string;
  recipient_name?: string | null;
  actor_name?: string | null;
  actor_username?: string | null;
  type: "like" | "response" | "reply" | "repost" | "follow";
  post_id?: string | null;
  response_id?: string | null;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);

const copyFor = (type: NotificationPayload["type"], actor: string) => {
  switch (type) {
    case "like": return { subject: "Someone liked your post on Gista", line: `${actor} liked your post.` };
    case "response": return { subject: "Someone commented on your Gista post", line: `${actor} commented on your post.` };
    case "reply": return { subject: "You have a new reply on Gista", line: `${actor} replied to your comment.` };
    case "repost": return { subject: "Your post was reposted on Gista", line: `${actor} reposted your post.` };
    case "follow": return { subject: "You have a new follower on Gista", line: `${actor} started following you.` };
    default: return { subject: "New activity on Gista", line: `${actor} interacted with your Gista account.` };
  }
};

export async function POST(request: Request) {
  const secret = process.env.GISTA_NOTIFICATION_WEBHOOK_SECRET;
  const supplied = request.headers.get("x-gista-webhook-secret");
  if (!secret || !supplied || supplied !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: NotificationPayload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const allowed = ["like", "response", "reply", "repost", "follow"];
  if (
    !payload?.notification_id ||
    !payload.recipient_email ||
    !allowed.includes(payload.type)
  ) {
    return NextResponse.json({ error: "Invalid notification payload" }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Email delivery is not configured" }, { status: 503 });

  const actor = payload.actor_name?.trim() || "Someone";
  const copy = copyFor(payload.type, actor);
  const destination = payload.post_id && payload.type !== "follow"
    ? `https://mygista.com/post/${encodeURIComponent(payload.post_id)}`
    : "https://mygista.com/notifications";
  const safeActor = escapeHtml(actor);
  const safeName = escapeHtml(payload.recipient_name?.trim() || "there");
  const safeDestination = escapeHtml(destination);

  const html = `<!doctype html><html><body style="margin:0;padding:32px 12px;background:#f5efff;font-family:Arial,sans-serif;color:#241a2e"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:18px;padding:32px 28px;text-align:center"><img src="https://mygista.com/gista-icon.PNG" width="56" height="56" alt="Gista" style="display:block;margin:0 auto 20px;border-radius:14px"><p style="margin:0 0 8px;color:#8e19f3;font-weight:700">GISTA</p><h1 style="font-size:24px;margin:0 0 14px">You have an update</h1><p style="font-size:16px;line-height:1.6;margin:0 0 8px">Hi ${safeName},</p><p style="font-size:16px;line-height:1.6;margin:0 0 24px">${safeActor} ${copy.line.slice(actor.length + 1)}</p><a href="${safeDestination}" style="display:inline-block;background:#8e19f3;color:#fff;text-decoration:none;font-weight:700;padding:14px 24px;border-radius:10px">View on Gista</a><p style="font-size:12px;color:#777;margin:28px 0 0">Gista — Built For Our Everyday Conversation</p><p style="font-size:12px;color:#777;margin:8px 0 0">Manage these alerts in Settings → Email Notifications.</p></div></body></html>`;
  const text = `Hi ${payload.recipient_name?.trim() || "there"},\n\n${copy.line}\n\nView on Gista: ${destination}\n\nManage these alerts in Settings → Email Notifications.\nGista — Built For Our Everyday Conversation`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `gista-notification-${payload.notification_id}`,
    },
    body: JSON.stringify({
      from: process.env.GISTA_WELCOME_EMAIL_FROM || "Gista <no-reply@mail.mygista.com>",
      to: [payload.recipient_email],
      subject: copy.subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    console.error("Gista notification email failed", response.status, details.slice(0, 500));
    return NextResponse.json({ error: "Email delivery failed" }, { status: 502 });
  }

  return NextResponse.json({ success: true });
}
