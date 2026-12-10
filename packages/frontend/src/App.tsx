import React, { Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./components/Layout";
import { Layout } from "./components/Layout";

const Login = React.lazy(() => import("./pages/Login"));
const Overview = React.lazy(() => import("./pages/Overview"));
const WebsiteManager = React.lazy(() => import("./pages/WebsiteManager"));
const KeywordManagement = React.lazy(() => import("./pages/KeywordManagement"));
const ContentManagement = React.lazy(() => import("./pages/ContentManagement"));
const TechnicalSEO = React.lazy(() => import("./pages/TechnicalSEO"));
const Analytics = React.lazy(() => import("./pages/Analytics"));
const AutomationCenter = React.lazy(() => import("./pages/AutomationCenter"));
const Settings = React.lazy(() => import("./pages/Settings"));
const Competitors = React.lazy(() => import("./pages/Competitors"));
const Insights = React.lazy(() => import("./pages/Insights"));
const DomainResearch = React.lazy(() => import("./pages/DomainResearch"));

function RouteFallback() {
  return <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f7f7f8" }}><div className="spinner" aria-label="Loading" /></div>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}
function AuthRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  return user ? <Navigate to="/" replace /> : <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<AuthRoute><Login /></AuthRoute>} />
            <Route path="/" element={<ProtectedRoute><Layout><Overview /></Layout></ProtectedRoute>} />
            <Route path="/overview" element={<Navigate to="/" replace />} />
            <Route path="/websites" element={<ProtectedRoute><Layout><WebsiteManager /></Layout></ProtectedRoute>} />
            <Route path="/keywords" element={<ProtectedRoute><Layout><KeywordManagement /></Layout></ProtectedRoute>} />
            <Route path="/content" element={<ProtectedRoute><Layout><ContentManagement /></Layout></ProtectedRoute>} />
            <Route path="/tech-seo" element={<ProtectedRoute><Layout><TechnicalSEO /></Layout></ProtectedRoute>} />
            <Route path="/competitors" element={<ProtectedRoute><Layout><Competitors /></Layout></ProtectedRoute>} />
            <Route path="/domain-research" element={<ProtectedRoute><Layout><DomainResearch /></Layout></ProtectedRoute>} />
            <Route path="/insights" element={<ProtectedRoute><Layout><Insights /></Layout></ProtectedRoute>} />
            <Route path="/analytics" element={<ProtectedRoute><Layout><Analytics /></Layout></ProtectedRoute>} />
            <Route path="/automation" element={<ProtectedRoute><Layout><AutomationCenter /></Layout></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Layout><Settings /></Layout></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
