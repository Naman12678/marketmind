import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Check, FlaskConical, GitCompareArrows, Mail, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Avatar, CountUp, Skeleton } from "../components/Bits";
import { api } from "../lib/api";
import { fmtDate, statusLabel } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { usePref } from "../lib/prefs";

export default function Profile() {
  useTitle("Profile");
  const { user, setUser } = useAuth();
  const profile = useQuery({ queryKey: ["profile"], queryFn: api.profile });
  const [avatar, setAvatar] = usePref<number>("avatar", 0);
  const [bio, setBio] = usePref<string>("bio", "");
  const [name, setName] = useState(user?.name ?? "");
  const [msg, setMsg] = useState("");

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    try { setUser(await api.updateName(name.trim())); setMsg("Saved"); } catch (err) { setMsg((err as Error).message); }
  };
  const p = profile.data;
  const stats = [
    { label: "Research runs", value: p?.research_total ?? 0, Icon: FlaskConical },
    { label: "Completed", value: p?.research_completed ?? 0, Icon: Check },
    { label: "On your watchlist", value: p?.watchlist ?? 0, Icon: Star },
    { label: "Saved comparisons", value: p?.comparisons ?? 0, Icon: GitCompareArrows },
  ];

  return (
    <>
      <header className="profile-head">
        <Avatar name={user?.name ?? ""} color={avatar} size={88} />
        <div>
          <h1 className="pagetitle">{user?.name}</h1>
          <p className="muted meta">
            <span><Mail size={15} aria-hidden="true" /> {user?.email}</span>
            {user?.created_at && <span><CalendarDays size={15} aria-hidden="true" /> Member since {fmtDate(user.created_at)}</span>}
          </p>
        </div>
      </header>

      <section aria-labelledby="st">
        <h2 id="st" className="sectiontitle">Your activity</h2>
        {profile.isLoading && <Skeleton lines={2} height={40} />}
        {p && (
          <ul className="statcards">
            {stats.map(({ label, value, Icon }, i) => (
              <li key={label} style={{ animationDelay: `${i * 80}ms` }}>
                <Icon size={20} aria-hidden="true" />
                <span className="statnum"><CountUp value={value} /></span>
                <span className="muted small">{label}</span>
              </li>
            ))}
          </ul>
        )}
        {p?.last_research && (
          <p className="muted">Latest research: <Link to={`/research/${p.last_research.id}`} className="strong">{p.last_research.company ?? p.last_research.query}</Link>, {statusLabel(p.last_research.status).toLowerCase()} on {fmtDate(p.last_research.created_at)}.</p>
        )}
      </section>

      <div className="two-col even">
        <section aria-labelledby="pf">
          <h2 id="pf" className="sectiontitle">About you</h2>
          <form onSubmit={saveName} className="narrow">
            <div className="field"><label htmlFor="pn">Name</label>
              <input id="pn" value={name} maxLength={80} required onChange={(e) => { setName(e.target.value); setMsg(""); }} /></div>
            <button type="submit" className="secondary" disabled={!name.trim() || name.trim() === user?.name}>Save name</button>
            <span className="muted small" role="status"> {msg}</span>
          </form>
          <div className="field spaced-top">
            <label htmlFor="bio">Short bio <span className="muted small">(only you can see it)</span></label>
            <textarea id="bio" rows={3} maxLength={280} value={bio} placeholder="What do you invest in, and how long for?" onChange={(e) => setBio(e.target.value)} />
            <p className="hint">{bio.length}/280, saved automatically to your account.</p>
          </div>
        </section>

        <section aria-labelledby="av">
          <h2 id="av" className="sectiontitle">Avatar colour</h2>
          <div role="radiogroup" aria-label="Avatar colour" className="swatches">
            {Array.from({ length: 8 }, (_, i) => (
              <button key={i} type="button" role="radio" aria-checked={avatar === i} aria-label={`Colour ${i + 1}`}
                      className={`avatar av${i} pick`} onClick={() => setAvatar(i)}>{avatar === i && <Check size={18} aria-hidden="true" />}</button>
            ))}
          </div>
          <p className="hint">Your colour follows you to every device you sign in on.</p>
        </section>
      </div>
    </>
  );
}
