import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { RealtimeProvider } from "./context/RealtimeContext";
import { TrackerProvider } from "./context/TrackerContext";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/Spinner";
import { AuthPage } from "./pages/AuthPage";
import { DashboardPage } from "./pages/DashboardPage";
import { SessionPage } from "./pages/SessionPage";
import { MoodPage } from "./pages/MoodPage";
import { RewardsPage } from "./pages/RewardsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ChatPage } from "./pages/ChatPage";
import { TeamPage } from "./pages/TeamPage";

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner label="Loading your account" />;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <RealtimeProvider>
      <TrackerProvider>
        <Layout />
      </TrackerProvider>
    </RealtimeProvider>
  );
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<PublicOnly><AuthPage mode="login" /></PublicOnly>} />
            <Route path="/register" element={<PublicOnly><AuthPage mode="register" /></PublicOnly>} />
            <Route element={<Protected />}>
              <Route index element={<DashboardPage />} />
              <Route path="session" element={<SessionPage />} />
              <Route path="mood" element={<MoodPage />} />
              <Route path="rewards" element={<RewardsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="chat" element={<ChatPage />} />
              <Route path="team" element={<TeamPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
