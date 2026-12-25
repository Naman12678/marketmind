import { Link } from "react-router-dom";
import { ThemeToggle } from "../components/Bits";
import { useAuth } from "../auth";
import { useTitle } from "../lib/hooks";

export default function Legal() {
  useTitle("Disclaimer and privacy");
  const { user } = useAuth();
  return (
    <div className="legal">
      <header className="land-nav">
        <Link to="/" className="brand"><span className="logo-mark" aria-hidden="true" />MarketMind</Link>
        <div className="land-nav-r"><ThemeToggle />{user ? <Link to="/dashboard" className="primary sm">Open dashboard</Link> : <Link to="/login" className="secondary sm">Sign in</Link>}</div>
      </header>
      <main className="legal-body">
        <h1 className="pagetitle">Disclaimer and privacy</h1>
        <p className="muted">A plain-language summary of what MarketMind is, what it uses and what it keeps.</p>

        <h2>Not investment advice</h2>
        <p>MarketMind produces research notes with AI analysts. It does not recommend buying, selling or holding any security and does not give price targets. Notes can be wrong or incomplete. Read the sources, form your own view, and consider speaking to a registered adviser before you invest.</p>

        <h2>How the notes are made</h2>
        <p>The analysts are language models. They read market figures and public web pages found by search, then argue. Every claim in a note must cite a source, and the app checks that the citation exists and that numbers match the cited text. That check shows a claim traces to a source, not that the source supports it. Claims that fail are listed and left out.</p>

        <h2>Where the data comes from</h2>
        <p>Prices, figures and headlines come from Yahoo Finance and may be delayed or inaccurate. Documents come from web search. Market data has its own usage terms; this app is intended for personal research.</p>

        <h2>What is stored about you</h2>
        <ul>
          <li>Your name, email and a salted password hash. Passwords are never stored in plain text.</li>
          <li>Your watchlist, research runs and notes, saved comparisons, and preferences such as theme, avatar and bio.</li>
          <li>A sign-in cookie that keeps you signed in for up to 14 days. Some preferences are also kept in your browser so pages remember your choices; they are removed when you log out.</li>
        </ul>

        <h2>Your control</h2>
        <p>You can download everything stored about you or delete your account and all of it from Settings.</p>
      </main>
    </div>
  );
}
