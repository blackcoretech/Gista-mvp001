import Link from "next/link";

const sections = [
  {
    title: "1. Create your first Post",
    body: "Tap Create in the bottom navigation. Choose Text to share a thought or story, Photo to add an image and optional caption, or Voice to record a voice Post. Voice Posts can be up to 2 minutes. Add an optional category, then tap Post.",
  },
  {
    title: "2. Post anonymously (optional)",
    body: "When creating a Text or Photo Post, switch on Post Anonymously to publish under an anonymous alias. Voice Posts cannot currently be anonymous. Anonymous Posts go through moderation before appearing publicly and do not appear in your profile's Posts area. Your identity is not shown to other users, but Gista retains the account association for safety and moderation.",
  },
  {
    title: "3. Explore the feeds",
    body: "Discover helps you find conversations from across Gista. Following shows Posts from people you follow. Trending highlights conversations gaining attention. Pull down on Discover to refresh its selection.",
  },
  {
    title: "4. Join a conversation",
    body: "Open a Post to read the discussion. Tap Comment to add a text comment or record a voice comment. You can also reply to other comments. Voice responses can be up to 60 seconds.",
  },
  {
    title: "5. React, Repost and share",
    body: "Like Posts you enjoy, Repost a Post to share it with your audience, or use Share to send it to others. Reposting creates a separate activity on your profile; it does not transfer the original Post's likes or other engagement metrics to you.",
  },
  {
    title: "6. Follow people and manage your profile",
    body: "Visit someone's profile and tap Follow to see their Posts in your Following feed. Your profile shows your Followers, Following and Conversations. Use Edit Profile to update your profile information and photo.",
  },
  {
    title: "7. Understand Post DNA",
    body: "Open Post DNA on a conversation to see how it is performing, including its growth, activity and trending signals. These indicators help you understand how a conversation is developing.",
  },
  {
    title: "8. Manage notifications",
    body: "Open Notifications from the bottom navigation to see activity such as likes, comments, replies, reposts and new followers. In Settings, you can manage the email notification preferences available for your account.",
  },
  {
    title: "9. Control your privacy and safety",
    body: "Open Settings to manage your account, appearance, privacy and security. You can make your account private, hide your Following list, review your anonymous Posts, and view blocked users. Use the Post menu to report content or choose Not Interested. You can block accounts you do not want interacting with you.",
  },
  {
    title: "10. Get help",
    body: "Go to Settings → Help & Support → Help Center to contact the Gista team privately about an account problem, safety concern, bug or other issue.",
  },
];

export default function HowToUsePage() {
  return (
    <main className="content">
      <header className="simple-header">
        <Link href="/help">‹ Help Center</Link>
        <strong>How to Use Gista</strong>
        <span />
      </header>
      <section className="create-card">
        <h2>Welcome to Gista</h2>
        <p>
          Gista is a conversation-first social platform. Share what is on your
          mind, discover what others are saying, and take part in the
          conversation.
        </p>
        <p>
          <strong>Share → Discover → Talk → Repost → Keep the conversation going.</strong>
        </p>
      </section>
      {sections.map(({ title, body }) => (
        <section className="create-card" key={title}>
          <h3>{title}</h3>
          <p>{body}</p>
        </section>
      ))}
      <section className="create-card">
        <h2>Need more help?</h2>
        <p>Visit the Help Center or contact Gista Support.</p>
        <Link className="primary small" href="/help">Open Help Center →</Link>
      </section>
    </main>
  );
}
