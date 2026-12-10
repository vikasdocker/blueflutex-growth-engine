import React, { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { LayoutDashboard, Home, Calculator, FileText, ClipboardList, BarChart3, Activity, Settings, LogOut, Menu, X, Search, Globe2 } from "lucide-react";
import { Button } from "./ui";
import { getSession, logout, SessionUser } from "../lib/auth";

interface NavItem { label: string; href: string; icon: React.ElementType; }
const NAV: NavItem[] = [
  { label: "Overview", href: "/", icon: LayoutDashboard },
  { label: "Domain Research", href: "/domain-research", icon: Globe2 },
  { label: "Websites", href: "/websites", icon: Home },
  { label: "Keywords", href: "/keywords", icon: Calculator },
  { label: "Competitors", href: "/competitors", icon: Search },
  { label: "Insights", href: "/insights", icon: BarChart3 },
  { label: "Content", href: "/content", icon: FileText },
  { label: "Technical SEO", href: "/tech-seo", icon: ClipboardList },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Automation", href: "/automation", icon: Activity },
  { label: "Settings", href: "/settings", icon: Settings },
];

interface AuthContextType { user: SessionUser | null; loading: boolean; logout: () => Promise<void>; refresh: () => Promise<void>; }
const AuthContext = createContext<AuthContextType>({ user: null, loading: true, logout: async () => {}, refresh: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = async () => {
    const u = await getSession();
    setUser(u);
  };
  useEffect(() => {
    let mounted = true;
    getSession().then((u) => { if (mounted) setUser(u); }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);
  const handleLogout = async () => { await logout(); setUser(null); };
  return <AuthContext.Provider value={{ user, loading, logout: handleLogout, refresh }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }

interface LayoutProps { children: ReactNode; }
export function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const onLogout = async () => { await logout(); navigate("/login", { replace: true }); };

  const navItems = NAV.map((item) => (
    <li key={item.href} className="nav-item">
      <NavLink
        to={item.href}
        end={item.href === "/"}
        className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
        onClick={() => setMobileOpen(false)}
      >
        <item.icon />
        <span>{item.label}</span>
      </NavLink>
    </li>
  ));

  return (
    <div className="app">
      {mobileOpen && <button className="sidebar-backdrop" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-icon">BF</div>
          <span>Growth Engine</span>
          <button className="sidebar-close" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <nav className="sidebar-nav"><ul className="nav">{navItems}</ul></nav>
        <div className="sidebar-footer">
          <div className="user-profile">
            <div className="user-avatar">{user?.email?.[0]?.toUpperCase() ?? "?"}</div>
            <div className="user-meta">
              <span className="user-name">{user?.email ?? "Signed in"}</span>
              <span className="user-email">{user?.role ?? ""}</span>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onLogout} style={{ width: "100%", justifyContent: "flex-start", marginTop: "var(--space-2)" }}>
            <LogOut size={16} /> Sign out
          </Button>
        </div>
      </aside>
      <div className="app-body">
        <header className="header">
          <button className="mobile-menu-btn" aria-label="Open menu" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
          <div className="header-spacer" />
          <span className="small header-date">{new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
        </header>
        <main className="main"><div className="content page-enter" key={location.pathname}>{children}</div></main>
      </div>
    </div>
  );
}
