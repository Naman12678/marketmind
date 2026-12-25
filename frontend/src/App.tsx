import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { GuestOnly, RequireAuth } from "./auth";
import Layout from "./components/Layout";
import { LoginPage, SignupPage } from "./pages/AuthPages";
import Dashboard from "./pages/Dashboard";
import Landing from "./pages/Landing";
import Ipos from "./pages/Ipos";
import Legal from "./pages/Legal";
import NotFound from "./pages/NotFound";
import Profile from "./pages/Profile";
import ResearchList from "./pages/ResearchList";
import ResearchRoom from "./pages/ResearchRoom";
import Settings from "./pages/Settings";
import Watchlist from "./pages/Watchlist";

// Pages that draw charts are loaded on demand so the landing page stays light.
const Compare = lazy(() => import("./pages/Compare"));
const Stock = lazy(() => import("./pages/Stock"));

export default function App() {
  return (
    <Suspense fallback={<div className="boot" role="status"><span className="spinner" aria-hidden="true" /> Loading…</div>}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/legal" element={<Legal />} />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="watchlist" element={<Watchlist />} />
          <Route path="stock/:symbol" element={<Stock />} />
          <Route path="research" element={<ResearchList />} />
          <Route path="research/:id" element={<ResearchRoom />} />
          <Route path="ipos" element={<Ipos />} />
          <Route path="compare" element={<Compare />} />
          <Route path="profile" element={<Profile />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
  );
}
