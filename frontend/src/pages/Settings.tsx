import { useState, type FormEvent } from "react";
import { Download, Monitor, Moon, Sun } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { PasswordField } from "./AuthPages";
import { api } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { chooseTheme, getTheme, type Theme, useTheme } from "../lib/theme";

const THEMES: Array<[Theme, string, typeof Sun]> = [["system", "System", Monitor], ["light", "Light", Sun], ["dark", "Dark", Moon]];

export default function Settings() {
  useTitle("Settings");
  const { setUser, clearLocalData } = useAuth();
  const navigate = useNavigate();
  const theme = useTheme() ?? getTheme();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [delPw, setDelPw] = useState("");
  const [delErr, setDelErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword(current, next);
      setCurrent(""); setNext("");
      setPwMsg({ ok: true, text: "Password changed. Other devices have been signed out." });
    } catch (err) { setPwMsg({ ok: false, text: (err as Error).message }); }
  };
  const removeAccount = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.deleteAccount(delPw); clearLocalData(); setUser(null); navigate("/", { replace: true }); }
    catch (err) { setDelErr((err as Error).message); }
  };

  return (
    <>
      <h1 className="pagetitle">Settings</h1>

      <section className="setting" aria-labelledby="s-look">
        <h2 id="s-look" className="sectiontitle">Appearance</h2>
        <div role="radiogroup" aria-label="Theme" className="segmented">
          {THEMES.map(([t, label, Icon]) => (
            <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => chooseTheme(t)}>
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <p className="hint">Your choice is saved to your account and follows you between devices.</p>
      </section>

      <section className="setting" aria-labelledby="s-pw">
        <h2 id="s-pw" className="sectiontitle">Password</h2>
        <form onSubmit={savePw} className="narrow">
          <PasswordField id="cur" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
          <PasswordField id="new" label="New password" value={next} onChange={setNext} autoComplete="new-password" hint="At least 8 characters." />
          <button type="submit" className="secondary" disabled={!current || next.length < 8}>Change password</button>
          {pwMsg && <p className={pwMsg.ok ? "ok-text" : "form-error"} role="status">{pwMsg.text}</p>}
        </form>
      </section>

      <section className="setting" aria-labelledby="s-data">
        <h2 id="s-data" className="sectiontitle">Your data</h2>
        <p className="narrow">Prices, figures and news come from Yahoo Finance; filings and articles from web search. You can download everything stored about you: your account details, watchlist, preferences, saved comparisons and research.</p>
        <a className="secondary btnlink" href="/api/account/export" download><Download size={17} aria-hidden="true" /> Download my data</a>
      </section>

      <section className="setting danger-zone" aria-labelledby="s-del">
        <h2 id="s-del" className="sectiontitle">Delete account</h2>
        {!confirmDel ? (
          <button type="button" className="secondary danger" onClick={() => setConfirmDel(true)}>Delete my account</button>
        ) : (
          <form onSubmit={removeAccount} className="narrow">
            <p>This permanently deletes your account, watchlist, comparisons and all research. Enter your password to confirm.</p>
            <PasswordField id="delpw" label="Password" value={delPw} onChange={(v) => { setDelPw(v); setDelErr(""); }} autoComplete="current-password" />
            {delErr && <p className="form-error" role="alert">{delErr}</p>}
            <button type="submit" className="primary dangerfill" disabled={!delPw}>Delete everything</button>{" "}
            <button type="button" className="linkbtn" onClick={() => { setConfirmDel(false); setDelPw(""); setDelErr(""); }}>Keep my account</button>
          </form>
        )}
      </section>
    </>
  );
}
