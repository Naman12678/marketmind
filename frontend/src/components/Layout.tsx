import { BarChart3, FlaskConical, LayoutDashboard, LogOut, Rocket, Settings as Cog, Star } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { usePref } from "../lib/prefs";
import { Avatar, ThemeToggle } from "./Bits";
import SearchBox from "./SearchBox";

const NAV = [
  { to: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { to: "/watchlist", label: "Watchlist", Icon: Star },
  { to: "/research", label: "Research", Icon: FlaskConical },
  { to: "/ipos", label: "IPOs", Icon: Rocket },
  { to: "/compare", label: "Compare", Icon: BarChart3 },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [avatar] = usePref<number>("avatar", 0);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <Link to="/dashboard" className="brand"><span className="logo-mark" aria-hidden="true" />MarketMind</Link>
        <nav aria-label="Main" className="mainnav">
          {NAV.map(({ to, label, Icon }) => (
            <NavLink key={to} to={to}><Icon size={18} aria-hidden="true" /><span>{label}</span></NavLink>
          ))}
        </nav>
        <SearchBox className="topsearch" label="Find a stock" placeholder="Find a stock"
                   onSelect={(h) => navigate(`/stock/${h.symbol}`)} />
        <div className="who">
          <ThemeToggle />
          <NavLink to="/profile" className="who-link" aria-label="Your profile">
            <Avatar name={user?.name ?? ""} color={avatar} size={34} />
            <span className="who-name">{user?.name}</span>
          </NavLink>
          <NavLink to="/settings" className="iconbtn" aria-label="Settings" title="Settings"><Cog size={19} aria-hidden="true" /></NavLink>
          <button type="button" className="iconbtn" aria-label="Log out" title="Log out"
                  onClick={() => { void logout().then(() => navigate("/")); }}>
            <LogOut size={19} aria-hidden="true" />
          </button>
        </div>
      </header>
      <main id="main" className="page">
        <div key={loc.pathname} className="route"><Outlet /></div>
      </main>
    </>
  );
}
