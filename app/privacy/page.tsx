import Link from "next/link";

export default function PrivacyPage() {
  return <main className="content">
    <header className="simple-header"><Link href="/settings">‹ Back to Settings</Link><strong>Privacy Policy</strong><span /></header>
    <section className="create-card" style={{lineHeight:1.7}}>
      <p style={{fontSize:12,fontWeight:800,color:"#176b3a",background:"#eaf7ef",padding:10,borderRadius:10}}>Effective from 16 December 2026 · Version 1.0</p>
      <h1>Gista Privacy Policy</h1>
      <p><strong>Effective date:</strong> 16 December 2026<br/><strong>Version:</strong> 1.0</p>
      <p>This Privacy Policy explains how Gista collects, uses, stores, shares and protects personal data when you use the Gista website, mobile web app and related services. It is intended to be read with our <Link href="/terms" style={{color:"#6d28d9",fontWeight:700}}>Terms of Service</Link>.</p>

      <h3>1. Who is responsible for your data?</h3>
      <p><strong>Data controller and Gista owner:</strong> Solomon Kelechi Enyinnaya, founder and owner of Gista, operating in an individual capacity under the Gista name. Gista is a product operated by its owner; this policy does not represent that Gista is an incorporated company.</p>
      <p><strong>Privacy contact:</strong> solomonenyinnaya14@gmail.com. You may also use the <Link href="/help" style={{color:"#6d28d9",fontWeight:700}}>Gista Help Center</Link>.</p>

      <h3>2. Nigerian data protection law</h3>
      <p>Gista processes personal data in accordance with applicable Nigerian law, including the Nigeria Data Protection Act 2023 (NDPA) and the Nigeria Data Protection Commission&apos;s General Application and Implementation Directive 2025 (GAID), as applicable. We aim to follow the principles of lawfulness, fairness, transparency, purpose limitation, data minimisation, accuracy, storage limitation, security and accountability.</p>

      <h3>3. Information we process</h3>
      <ul>
        <li><strong>Account and sign-in information:</strong> email address, username, account identifiers and authentication/security records.</li>
        <li><strong>Profile information:</strong> display name, username, profile photo, biography, account privacy choices and other details you choose to provide.</li>
        <li><strong>Posts and conversations:</strong> text, photographs, voice posts, comments, voice responses and media or files you submit.</li>
        <li><strong>Activity and social interactions:</strong> follows, likes, reposts/shares, saved posts, comments, notifications, blocks, reports and moderation decisions.</li>
        <li><strong>Anonymous-post information:</strong> the anonymous alias, post and moderation status shown in the service, together with the underlying account/post association retained privately so the feature can operate, be moderated and be protected against abuse.</li>
        <li><strong>Support and safety information:</strong> messages you send to support, reports, appeals and records needed to investigate misuse or protect users.</li>
        <li><strong>Technical information:</strong> service and security logs, diagnostic information and technical data that may be processed by hosting, authentication, database, email or device/browser services, such as IP address, browser/device details and timestamps.</li>
      </ul>
      <p>Please do not submit sensitive personal data about yourself or another person unless it is genuinely necessary and you have a lawful basis to do so. Avoid putting passwords, financial credentials, identity-document numbers or private contact details in public posts.</p>

      <h3>4. Why and on what legal basis we use information</h3>
      <p>Depending on the context, Gista relies on one or more lawful bases recognised by the NDPA, including:</p>
      <ul>
        <li><strong>Contract and steps before a contract:</strong> to create and secure your account and provide feeds, profiles, posts, comments, voice features, search, reposts and notifications you request.</li>
        <li><strong>Legitimate interests:</strong> to maintain and improve the service, prevent spam and abuse, moderate content, protect users and Gista, troubleshoot faults and keep appropriate security records. We consider your rights and reasonable expectations when relying on this basis.</li>
        <li><strong>Legal obligation:</strong> to comply with valid legal requirements, regulatory duties and lawful requests.</li>
        <li><strong>Consent:</strong> where the law requires consent for a particular activity. Where processing is based on consent, you may withdraw it; withdrawal does not make earlier lawful processing unlawful.</li>
        <li><strong>Vital interests:</strong> where necessary to protect someone&apos;s life or physical safety in an emergency.</li>
      </ul>

      <h3>5. Public profiles, private accounts and content visibility</h3>
      <p>Information and content you publish publicly may be visible to other Gista users and, depending on the feature, people outside Gista. Other people may screenshot, copy, quote or redistribute content they can access. Gista cannot control copies made by other users or third-party websites.</p>
      <p>If you enable a private account, Gista applies the in-app visibility restrictions for your profile and posts. If you enable private following, your following list is restricted as described in Settings. Settings and feature behaviour may change, so check the controls shown in the app before publishing something sensitive.</p>

      <h3>6. How anonymous posting works</h3>
      <p>When you publish an anonymous post, other users see the anonymous alias and avatar rather than your ordinary profile identity. Your account is still associated with the post in Gista&apos;s private systems. Anonymous posting is pseudonymous within the service; it is not a promise that Gista, its infrastructure providers or a competent authority can never identify the account behind a post.</p>
      <p>Anonymous posts may be held for moderation before they become visible. Moderation tools are designed to show moderators the post and anonymous presentation without exposing the author&apos;s account identity in the ordinary review queue. You can view your own anonymous-post history and moderation status in Settings.</p>
      <p>Access to the identity behind a specific anonymous post is restricted. Gista may disclose the minimum identity information necessary where required by a valid legal obligation or where a disclosure is otherwise permitted by applicable law and necessary to protect a person&apos;s rights or safety. Requests are assessed for authority, legal basis, scope and necessity; an owner-authorised disclosure is recorded in a restricted audit record. We will notify the affected user where legally permitted and appropriate. We do not promise absolute anonymity or automatic disclosure on an informal request.</p>

      <h3>7. Service providers and international processing</h3>
      <p>Gista uses third-party infrastructure to operate the service. Current providers include Supabase for authentication, database and related backend services; Vercel for hosting and deployment; and Resend for transactional email delivery. These providers process information on Gista&apos;s behalf or as separate service providers under their applicable terms and privacy documents. We may use additional providers if the service changes.</p>
      <p>These providers and their infrastructure may process or store information in countries outside Nigeria. Where personal data is transferred outside Nigeria, Gista will take steps required by the NDPA and applicable GAID, including assessing the transfer route and using an appropriate legal safeguard where required. The precise location of each data item may depend on provider configuration.</p>

      <h3>8. When information may be shared</h3>
      <p>Gista does not sell your personal data. Information may be shared only as reasonably necessary with service providers; with other users according to your visibility and interaction choices; with professional advisers who owe confidentiality duties; with a competent authority where legally required; or where necessary to protect users, prevent serious harm, investigate abuse or establish, exercise or defend legal claims. We seek to limit disclosures to what is relevant and necessary.</p>

      <h3>9. Security and data breaches</h3>
      <p>Gista uses technical and organisational safeguards appropriate to the nature of the information and risks, including access controls and restricted administrative functions. No online service can guarantee perfect security. If a personal data breach occurs, Gista will assess and respond to it and make notifications to the NDPC and affected people within the periods and in the circumstances required by section 40 of the NDPA and applicable directives. In particular, the Act requires notification to the Commission within 72 hours where a breach is likely to create a risk to individuals&apos; rights and freedoms, and communication to affected individuals where the breach is likely to create a high risk.</p>

      <h3>10. Retention and account deletion</h3>
      <p>Gista keeps personal data only for as long as reasonably necessary for the purposes described in this policy, including providing the service, meeting legal duties, resolving disputes, enforcing our Terms and protecting the platform. Retention can differ for account records, published content, voice/media files, support requests, security logs, moderation records and backups. Some records may remain for a limited period in protected backups or may be retained where lawfully necessary, even after an account or post is deleted. We do not promise that every copy disappears immediately.</p>
      <p>You can start account deletion from Settings. Deletion may remove or disable access to your account and associated content, subject to technical limits, other users&apos; lawful interactions (for example, reposts or replies), backup cycles and records that must be retained. You may contact us if you need help or wish to make a specific data request.</p>

      <h3>11. Your data protection rights</h3>
      <p>Subject to the NDPA and any applicable exceptions, you may request access to your personal data; correction of inaccurate or incomplete data; erasure; restriction of processing; portability where applicable; and object to processing based on legitimate interests. You may withdraw consent where consent is the basis. You may also complain to the Nigeria Data Protection Commission (NDPC). To exercise a right, email solomonenyinnaya14@gmail.com or use the <Link href="/help" style={{color:"#6d28d9",fontWeight:700}}>Gista Help Center</Link>. We may need to verify your identity before acting and will respond within the period required by applicable law.</p>

      <h3>12. Children</h3>
      <p>Gista is intended for adults aged 18 and above. Do not create an account if you are under 18. If we become aware that we have collected a child&apos;s personal data contrary to applicable law, we will take appropriate steps to investigate and delete or otherwise lawfully handle that information.</p>

      <h3>13. Changes to this policy</h3>
      <p>We may revise this policy when Gista, our providers or applicable law changes. The effective date and version will be updated at the top. We will give notice of material changes through the service or another reasonable channel and obtain fresh consent or agreement where the law requires it.</p>

      <h3>14. Contact and complaints</h3>
      <p><strong>Gista owner and data controller:</strong> Solomon Kelechi Enyinnaya<br/><strong>Email:</strong> solomonenyinnaya14@gmail.com</p>
      <p>You may also contact the Nigeria Data Protection Commission through its official channels if you believe your data protection rights have been infringed.</p>
      <p><strong>Important:</strong> This policy is Gista&apos;s current public-facing privacy notice, prepared with reference to Nigerian data protection law. It is not a legal opinion or certification. Gista&apos;s owner should obtain a Nigerian data-protection lawyer&apos;s review and maintain internal records, processor agreements, transfer assessments, retention schedules and operational procedures required by law.</p>
      <p><Link href="/terms" style={{color:"#6d28d9",fontWeight:750}}>Read Gista&apos;s Terms of Service →</Link></p>
    </section>
  </main>;
}
