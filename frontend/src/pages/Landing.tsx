import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, FileSearch, FlaskConical, Layers, MessagesSquare, Moon, ShieldCheck, Sparkles, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Reveal, ThemeToggle } from "../components/Bits";
import { AgentBadge } from "../lib/agents";
import { ROLES, ROLE_BRIEF } from "../lib/format";
import { useTitle } from "../lib/hooks";

const DEMO = [
  { agent: "bull", text: "Operating margin is 16.8% on the latest year’s revenue.", n: 1 },
  { agent: "bear", text: "A P/E of 24 is not cheap for 12% revenue growth.", n: 2 },
  { agent: "quant", text: "Return on equity of 18% has held for three years.", n: 3 },
  { agent: "macro", text: "Falling rates lower borrowing costs for the sector.", n: 4 },
  { agent: "risk", text: "One customer drives a large share of orders.", n: 5 },
];

function DemoCard() {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const total = DEMO.length * 2 + 4;
  const [tick, setTick] = useState(reduced ? total : 4);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setTick((t) => (t >= total + 3 ? 0 : t + 1)), 900);
    return () => clearInterval(id);
  }, [reduced, total]);

  const shown = Math.min(DEMO.length, Math.floor(tick / 2));
  const typing = tick % 2 === 1 && shown < DEMO.length ? DEMO[shown].agent : null;
  const verifying = tick >= DEMO.length * 2 + 1;
  const verified = tick >= DEMO.length * 2 + 3;

  return (
    <div className="demo" aria-label="Example of a research run, with a fictional company">
      <div className="demo-bar"><span className="live-dot" aria-hidden="true" /> Example run <span className="muted small">fictional company</span></div>
      <ol className="demo-feed">
        {DEMO.slice(0, shown).map((m) => (
          <li key={m.agent} className="demo-msg">
            <AgentBadge name={m.agent} size={16} />
            <div><strong>{ROLES[m.agent]}</strong><p>{m.text} <sup className="cite"><span className="cite-link">{m.n}</span></sup></p></div>
          </li>
        ))}
        {typing && (
          <li className="demo-msg typing" key={`t-${typing}`}>
            <AgentBadge name={typing} size={16} />
            <div><strong>{ROLES[typing]}</strong><p className="muted">reading the evidence<span className="dots" aria-hidden="true"><i /><i /><i /></span></p></div>
          </li>
        )}
        {verifying && (
          <li className="demo-msg check" key="v">
            <span className="agent-badge ok" aria-hidden="true"><ShieldCheck size={16} /></span>
            <div><strong>Claim check</strong><p className={verified ? "ok-text" : "muted"}>{verified ? "5 of 5 claims matched their sources." : "Checking each claim against its source…"}</p></div>
          </li>
        )}
      </ol>
    </div>
  );
}

const STEPS = [
  { Icon: Sparkles, title: "Ask", text: "Type a company name or NSE ticker." },
  { Icon: FileSearch, title: "Gather", text: "Market figures, filings and news are collected and read." },
  { Icon: MessagesSquare, title: "Debate", text: "Five analysts make their cases, then challenge each other." },
  { Icon: ShieldCheck, title: "Verify and write", text: "Each claim is checked against its source before the note is written." },
];
const FEATURES = [
  { Icon: FlaskConical, title: "A research room you can watch", text: "See each analyst’s points arrive one by one, then the note being written." },
  { Icon: ShieldCheck, title: "Claims you can trace", text: "Numbered citations open the exact source. Claims that fail the check are listed, not hidden." },
  { Icon: BarChart3, title: "Charts and comparisons", text: "Price history, key figures and side-by-side comparisons that stay put when you leave the page." },
  { Icon: Star, title: "Watchlist and notes", text: "Follow stocks, sort your list, and keep your own notes next to each piece of research." },
  { Icon: Layers, title: "Saved everywhere", text: "Your watchlist, preferences and comparisons are saved to your account, on every device." },
  { Icon: Moon, title: "Light and dark", text: "Switch themes any time. It remembers your choice." },
];
const FAQ = [
  ["Does it tell me what to buy?", "No. It explains the case for and against a company and where the evidence is thin. It gives no buy, sell or hold calls and no price targets."],
  ["Can the AI be wrong?", "Yes. That is why every claim cites a source and gets checked, and why failed claims are shown. Treat a note as a starting point for your own reading."],
  ["Which companies does it cover?", "Companies listed on NSE or BSE that Yahoo Finance has data for. Banks and financial firms need different measures, so notes on them are less reliable."],
  ["Where does the data come from?", "Prices and figures from Yahoo Finance, which can be delayed. Filings and news from web search, with the source named in every note."],
  ["Is it free?", "You bring the model and search keys when you run it yourself, so the costs are whatever those services charge you."],
];

export default function Landing() {
  useTitle("");
  const { user } = useAuth();
  return (
    <div className="landing">
      <header className="land-nav">
        <Link to="/" className="brand"><span className="logo-mark" aria-hidden="true" />MarketMind</Link>
        <nav aria-label="Sections" className="land-links">
          <a href="#how">How it works</a><a href="#analysts">Analysts</a><a href="#features">Features</a><a href="#faq">FAQ</a>
        </nav>
        <div className="land-nav-r">
          <ThemeToggle />
          {user ? <Link to="/dashboard" className="primary sm">Open dashboard <ArrowRight size={16} aria-hidden="true" /></Link> : (
            <><Link to="/login" className="linkbtn plain">Sign in</Link><Link to="/signup" className="primary sm">Get started</Link></>
          )}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="blob b1" aria-hidden="true" /><div className="blob b2" aria-hidden="true" /><div className="blob b3" aria-hidden="true" />
          <div className="hero-copy">
            <p className="kicker"><Sparkles size={16} aria-hidden="true" /> For Indian listed companies</p>
            <h1>Five analysts argue about a stock so you can read the best of it.</h1>
            <p className="lede">Ask about a company. A bull, a bear, a quant, a macro analyst and a risk manager build their cases from real data, challenge each other, and hand you a note where every claim points to its source.</p>
            <div className="hero-cta">
              {user ? <Link to="/dashboard" className="primary lg">Open your dashboard <ArrowRight size={18} aria-hidden="true" /></Link> : (
                <><Link to="/signup" className="primary lg">Create a free account <ArrowRight size={18} aria-hidden="true" /></Link>
                  <Link to="/login" className="secondary lg">Sign in</Link></>
              )}
            </div>
            <p className="muted small">Research for information only, not investment advice.</p>
          </div>
          <div className="hero-art"><DemoCard /></div>
        </section>

        <section id="how" className="section">
          <Reveal><h2 className="landing-h">How it works</h2></Reveal>
          <ol className="steps">
            {STEPS.map(({ Icon, title, text }, i) => (
              <li key={title}><Reveal delay={i * 90}>
                <span className="step-icon"><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3><p className="muted">{text}</p>
              </Reveal></li>
            ))}
          </ol>
        </section>

        <section id="analysts" className="section tint">
          <Reveal><h2 className="landing-h">Meet the committee</h2><p className="muted lead">Five views, deliberately in tension.</p></Reveal>
          <ul className="analysts">
            {Object.keys(ROLES).map((k, i) => (
              <li key={k}><Reveal delay={i * 70}>
                <AgentBadge name={k} size={22} />
                <h3>{ROLES[k]}</h3><p className="muted">{ROLE_BRIEF[k]}</p>
              </Reveal></li>
            ))}
          </ul>
        </section>

        <section id="features" className="section">
          <Reveal><h2 className="landing-h">What you get</h2></Reveal>
          <ul className="features">
            {FEATURES.map(({ Icon, title, text }, i) => (
              <li key={title}><Reveal delay={(i % 3) * 80}>
                <Icon size={24} aria-hidden="true" /><h3>{title}</h3><p className="muted">{text}</p>
              </Reveal></li>
            ))}
          </ul>
        </section>

        <section className="section honest">
          <Reveal>
            <h2 className="landing-h">What it will not do</h2>
            <p>It will not tell you what to buy, predict prices, or promise that a note is right. It shows its evidence, marks what it could not confirm, and leaves the decision with you.</p>
          </Reveal>
        </section>

        <section id="faq" className="section">
          <Reveal><h2 className="landing-h">Questions</h2></Reveal>
          <div className="faq">
            {FAQ.map(([q, a]) => (<details key={q}><summary>{q}</summary><p className="muted">{a}</p></details>))}
          </div>
        </section>

        <section className="section cta-band">
          <Reveal>
            <h2 className="landing-h">See the committee work on a company you follow.</h2>
            {user ? <Link to="/dashboard" className="primary lg">Open your dashboard</Link> : <Link to="/signup" className="primary lg">Create a free account <ArrowRight size={18} aria-hidden="true" /></Link>}
          </Reveal>
        </section>
      </main>

      <footer className="land-foot">
        <span className="brand"><span className="logo-mark" aria-hidden="true" />MarketMind</span>
        <nav aria-label="Footer"><Link to="/legal">Disclaimer and privacy</Link>{!user && <Link to="/login">Sign in</Link>}</nav>
        <p className="muted small">Not investment advice. Data from Yahoo Finance and web search; it may be delayed or wrong.</p>
      </footer>
    </div>
  );
}
