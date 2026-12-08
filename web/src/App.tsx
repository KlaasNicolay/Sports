import { NavLink, Route, Routes, useLocation } from "react-router";
import { AuthGate, useMe } from "./auth";
import { Icon, type IconName } from "./components/ui";
import { Coach } from "./pages/Coach";
import { ExerciseProgress } from "./pages/ExerciseProgress";
import { Feed } from "./pages/Feed";
import { Friends } from "./pages/Friends";
import { Login } from "./pages/Login";
import { ResetPassword } from "./pages/ResetPassword";
import { Profile } from "./pages/Profile";
import { Programs } from "./pages/Programs";
import { Progress } from "./pages/Progress";
import { SessionPage } from "./pages/SessionPage";
import { Settings } from "./pages/Settings";
import { Train } from "./pages/Train";
import { WorkoutEditor } from "./pages/WorkoutEditor";

export function App() {
  // Een herstellink werkt ook als je niet (meer) kunt inloggen.
  const { pathname } = useLocation();
  if (pathname === "/reset") return <ResetPassword />;
  return (
    <AuthGate login={<Login />}>
      <Shell />
    </AuthGate>
  );
}

function Shell() {
  const me = useMe();
  const { pathname } = useLocation();
  // Tijdens het loggen en bouwen is de hele hoogte nodig; de tabbalk verdwijnt daar op de telefoon.
  const focus = pathname.startsWith("/train") || pathname.startsWith("/workouts/");
  const tabs: { to: string; label: string; icon: IconName; primary?: boolean }[] = [
    { to: "/", label: "Feed", icon: "feed" },
    { to: "/programs", label: "Programma's", icon: "blocks" },
    { to: "/train", label: "Train", icon: "play", primary: true },
    { to: "/progress", label: "Voortgang", icon: "chart" },
    { to: `/u/${me.handle}`, label: "Profiel", icon: "user" },
  ];

  return (
    <div className="shell" data-focus={focus ? "" : undefined}>
      <nav className="nav" aria-label="Hoofdmenu">
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          Exposure
        </span>
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === "/"} className="nav-link" data-primary={t.primary ? "" : undefined}>
            <Icon name={t.icon} size={22} filled={t.primary} />
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/programs" element={<Programs />} />
          <Route path="/workouts/:id" element={<WorkoutEditor />} />
          <Route path="/train" element={<Train />} />
          <Route path="/coach" element={<Coach />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/progress/:id" element={<ExerciseProgress />} />
          <Route path="/s/:id" element={<SessionPage />} />
          <Route path="/u/:handle" element={<Profile />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Feed />} />
        </Routes>
      </main>
    </div>
  );
}
