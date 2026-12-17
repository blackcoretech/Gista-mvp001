import Link from "next/link";

const sections = [
  {
    title: "1. Create a Post",
    body: "Tap Create in the bottom navigation. Choose Text to share a thought, story or opinion; Photo to add an image and an optional caption; or Voice to record a voice Post. Voice Posts can be up to 2 minutes. Add an optional category, then tap Post.",
  },
  {
    title: "2. Post anonymously (optional)",
    body: "When creating a Text or Photo Post, turn on Post Anonymously to publish under an anonymous alias. Anonymous posting is not available for Voice Posts. Anonymous Posts are reviewed through Gista's moderation process before appearing publicly and do not appear in your profile's Posts area. Your account remains associated with the Post for authorised moderation and safety purposes; your identity is not displayed to other users.",
  },
  {
    title: "3. Explore Gista",
    body: "Use Discover to explore Posts from across Gista. Use Following to see Posts from people you follow. You can move between these feeds using the feed navigation at the top of the Home screen.",
  },
  {
    title: "4. Join the conversation",
    body: "Open a Post to read it and join the discussion. Tap the comment or response action to write a text comment. Where voice commenting is available, you can record a voice response of up to 60 seconds. You can also reply to comments and take part in the discussion.",
  },
  {
    title: "5. Like, Repost and share",
    body: "Like a Post to show appreciation. Tap Repost to share someone else's Post with your audience, or use Share to pass it along to others. A Repost is recorded as your activity, but the original Post's engagement metrics remain with the original Post.",
  },
  {
    title: "6. Follow people and manage your profile",
    body: "Visit someone's profile and tap Follow to keep up with their Posts in your Following feed. Your profile displays your Followers, Following and Conversations. Use Edit Profile to update your profile information and photo.",
  },
  {
    title: "7. Check your notifications",
    body: "Open Notifications from the bottom navigation to see activity related to your account, such as likes, comments, replies, reposts and new followers. You can manage the available email notification preferences in Settings.",
  },
  {
    title: "8. Manage privacy and safety",
    body: "Open Settings to manage your account, appearance, privacy and security. You can make your account private, hide your Following list, review your anonymous Posts and view blocked users. Use the options on a Post to report content or select Not Interested. You can also block accounts you do not want interacting with you.",
  },
  {
    title: "9. Get help",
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
