import Link from "next/link";

export default function AboutPage() {
  return (
    <main className="content">
      <header className="simple-header">
        <Link href="/settings">‹ Settings</Link>
        <strong>About Gista</strong>
        <span />
      </header>
      <section className="create-card">
        <div className="brand">
          <img src="/gista-icon.PNG" alt="Gista icon" width="34" height="34" style={{ objectFit: "contain", borderRadius: 0 }} />
          <span>Gista</span>
        </div>
        <h1>Built For Our Everyday Conversation.</h1>
        <p>
          Gista is a social platform where people share what is on their minds
          and take part in the conversations that follow. Share thoughts,
          stories, experiences, opinions, jokes, banter and ideas with a
          community of people.
        </p>
        <p><strong>Share → Talk → Discover → Talk again.</strong></p>
        <h2>What you can do on Gista</h2>
        <p>
          Create text, photo and voice Posts. Join conversations through text
          or voice comments and replies. Like and repost Posts, follow people,
          save Posts, and receive notifications about activity on your
          conversations.
        </p>
        <p>
          Gista also supports anonymous posting. Anonymous Posts use a public
          alias instead of displaying the account holder&apos;s profile, and are
          subject to Gista&apos;s review and moderation process.
        </p>
        <p>
          Discover conversations, keep up with people you follow, and take
          part at your own pace. Gista is built around expression and
          conversation—not popularity.
        </p>
        <small>Gista</small>
      </section>
    </main>
  );
}
