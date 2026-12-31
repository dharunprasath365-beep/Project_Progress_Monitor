import { Link } from 'react-router-dom'
import { ArrowLeft, Shield, FileText, Zap } from 'lucide-react'
import ThemeToggle from '../components/ThemeToggle'

function LegalShell({ icon: Icon, title, updated, children }) {
  return (
    <div className="min-h-screen bg-[#F6F7FB] text-slate-900">
      <header className="border-b border-slate-200 bg-white/85 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
              <Zap className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-extrabold text-slate-900">HackPulse</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to App
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="card-surface rounded-2xl p-6 sm:p-10 space-y-8">
          <div className="border-b border-slate-100 pb-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-700 mb-3">
              <Icon className="h-3.5 w-3.5" /> Legal
            </div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="mt-2 text-xs text-slate-500">Last updated: {updated}</p>
          </div>

          <div className="space-y-6 text-sm leading-relaxed text-slate-700">
            {children}
          </div>

          <div className="pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-4">
              <Link to="/privacy" className="font-semibold text-indigo-600 hover:text-indigo-700">
                Privacy Policy
              </Link>
              <Link to="/terms" className="font-semibold text-indigo-600 hover:text-indigo-700">
                Terms of Service
              </Link>
            </div>
            <span>HackPulse · Team Progress Workspace</span>
          </div>
        </div>
      </main>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-bold text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell icon={Shield} title="Privacy Policy" updated="December 31, 2026">
      <p>
        HackPulse respects your privacy. This Privacy Policy explains what information is collected when you use HackPulse to manage hackathons, competitions, paper presentations, meetings, and team progress, and how that information is used and protected.
      </p>

      <Section title="1. Information We Collect">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Account &amp; Profile Details:</strong> Name, email address, role/title, bio, optional avatar URL/color, GitHub username, and optional WhatsApp number you choose to provide.
          </li>
          <li>
            <strong>Workspace Content:</strong> Events/tracks, deliverables, progress updates, emoji reactions, comments, praises, reminders, invite links, and scheduled meetings you create inside the app.
          </li>
          <li>
            <strong>Google &amp; GitHub Sign-In Data (Optional):</strong> If you sign in or link Google or GitHub, we receive basic profile details (name, email, avatar, provider ID, GitHub handle). If you explicitly connect <strong>Google Calendar</strong>, we request the <code>calendar.events</code> permission solely to create calendar events and Google Meet links on your behalf. If you connect <strong>GitHub</strong>, your access token is used to read repository contributors and commits when you click <em>Sync from GitHub</em>.
          </li>
        </ul>
      </Section>

      <Section title="2. How We Use Your Information">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Authenticate your account and display your profile to collaborating team members.</li>
          <li>Power progress feeds, checklists, reminders, praise leaderboards, and the in-app workspace assistant.</li>
          <li>Generate Google Meet rooms and send meeting reminder emails to attendees you explicitly select.</li>
          <li>Sync GitHub commits and contributors when requested by a team member.</li>
        </ul>
        <p className="mt-2">
          We <strong>do not</strong> sell, rent, or trade your personal data or Google/GitHub user data to third parties, and we do not use your data for advertising.
        </p>
      </Section>

      <Section title="3. Google API Limited Use Disclosure">
        <p>
          HackPulse&apos;s use and transfer of information received from Google APIs adheres to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-600 underline hover:text-indigo-700"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. OAuth access tokens stored for optional Google Calendar or GitHub integrations are encrypted at rest.
        </p>
      </Section>

      <Section title="4. Data Storage & Security">
        <p>
          Application data is stored over TLS in managed PostgreSQL hosting (Neon), hosted via Render (API) and Vercel (web frontend). Passwords are hashed using bcrypt, authentication uses signed JWT tokens, and OAuth provider tokens are encrypted at rest.
        </p>
      </Section>

      <Section title="5. Third-Party Services">
        <p>
          Depending on features you actively use, data may interact with Google (OAuth, Calendar, Meet), GitHub (OAuth, repository sync), WhatsApp (client-side <code>wa.me</code> links), SMTP email providers (for meeting reminders), and optional AI model providers when configured by the deployment owner.
        </p>
      </Section>

      <Section title="6. Your Rights & Account Deletion">
        <p>
          You can update your profile anytime on <strong>My Profile</strong>, disconnect Google or GitHub on <strong>Team &amp; Connect</strong>, and permanently delete your account (and associated personal memberships, posts, reactions, praises, and assigned reminders) directly from <strong>Team &amp; Connect</strong> or via the API.
        </p>
      </Section>

      <Section title="7. Contact">
        <p>
          For privacy questions or data removal requests, contact the HackPulse maintainer at{' '}
          <a href="mailto:dharunprasath365@gmail.com" className="text-indigo-600 underline hover:text-indigo-700">
            dharunprasath365@gmail.com
          </a>
          .
        </p>
      </Section>
    </LegalShell>
  )
}

export function TermsPage() {
  return (
    <LegalShell icon={FileText} title="Terms of Service" updated="December 31, 2026">
      <p>
        By accessing or using HackPulse, you agree to these Terms of Service. If you do not agree, please do not use the application.
      </p>

      <Section title="1. Purpose & Eligibility">
        <p>
          HackPulse is a collaborative project and event progress tracker designed for hackathons, competitions, paper presentations, and team coordination. You must provide accurate account information and keep your login credentials secure.
        </p>
      </Section>

      <Section title="2. User Content & Acceptable Use">
        <p>
          You retain ownership of the content you post (progress updates, agendas, checklists, comments, praises, and links). You agree not to:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Use HackPulse to send spam, unsolicited emails, or abusive messages to teammates or third parties.</li>
          <li>Upload malicious links, secrets, or content that violates applicable laws or others&apos; rights.</li>
          <li>Attempt to disrupt, scrape, or bypass authentication and access controls of the service.</li>
        </ul>
      </Section>

      <Section title="3. Third-Party Integrations">
        <p>
          When you connect optional integrations such as Google Sign-In, Google Calendar / Meet, GitHub OAuth, Gmail compose links, or WhatsApp share links, your use of those services is also governed by their respective terms and policies. You can revoke HackPulse&apos;s access at any time from your Google or GitHub account settings or inside <strong>Team &amp; Connect</strong>.
        </p>
      </Section>

      <Section title="4. AI Assistant Responses">
        <p>
          The embedded HackPulse Assistant provides informational summaries derived from your workspace data and app documentation. Verify critical deadlines, deliverables, and submission requirements directly on your event pages before final submission.
        </p>
      </Section>

      <Section title="5. Service Availability & Disclaimer">
        <p>
          HackPulse is provided <strong>&ldquo;as is&rdquo;</strong> without warranties of uninterrupted uptime or fitness for a particular purpose. Features hosted on third-party infrastructure (including email delivery and free-tier cold starts) may occasionally experience delays.
        </p>
      </Section>

      <Section title="6. Account Termination">
        <p>
          You may stop using HackPulse and delete your account at any time. Workspace administrators may remove members who misuse the service or violate these terms.
        </p>
      </Section>

      <Section title="7. Changes & Contact">
        <p>
          We may update these terms as new features are added. Questions can be sent to{' '}
          <a href="mailto:dharunprasath365@gmail.com" className="text-indigo-600 underline hover:text-indigo-700">
            dharunprasath365@gmail.com
          </a>
          .
        </p>
      </Section>
    </LegalShell>
  )
}
