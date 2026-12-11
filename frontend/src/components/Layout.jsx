import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import api from "../api";
import { useEffect, useState } from "react";
import { LogOut, Search, X } from "lucide-react";

export default function Layout({ children }) {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifications, setNotifications] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [myRole, setMyRole] = useState(null);

  const fetchNotifications = () => {
    api.get("/notifications/").then(res => setNotifications(res.data)).catch(() => {});
  };

  useEffect(() => {
    const timeout = setTimeout(() => {
      logout();
      navigate("/login");
    }, 2 * 60 * 60 * 1000);
    return () => clearTimeout(timeout);
  }, [logout, navigate]);

  useEffect(() => {
    api.get("/group/")
      .then(res => {
        if (res.data.detail) setMyRole("pending");
        else setMyRole(res.data.my_role);
      })
      .catch(() => setMyRole(null));
    
    fetchNotifications();
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    try { await api.post("/auth/logout/"); } catch (_) {}
    logout();
    navigate("/login");
  };

  const markAsRead = async (id) => {
    try {
      await api.post(`/notifications/${id}/read/`);
      fetchNotifications();
    } catch (err) {
      console.error("Failed to mark read", err);
    }
  };

  const isAdmin = myRole === "admin" || user?.is_staff === true;

  const navigationGroups = [
    {
      title: "Overview",
      items: [
        { name: "Dashboard", path: "/dashboard" },
        { name: "Journal", path: "/journal" },
        { name: "Analytics", path: "/analytics", adminOnly: true },
      ]
    },
    {
      title: "Financials",
      items: [
        { name: "Contributions", path: "/contributions" },
        { name: "My Obligations", path: "/my-obligations" },
        { name: "Loans", path: "/loans" },
        { name: "Budgets", path: "/budgets", adminOnly: true },
        { name: "Investments", path: "/investments" },
        { name: "Reconciliation", path: "/reconciliation", adminOnly: true },
        { name: "Approvals", path: "/approvals", adminOnly: true },
      ]
    },
    {
      title: "Group Governance",
      items: [
        { name: "Members", path: "/members", adminOnly: true },
        { name: "Meetings", path: "/meetings" },
        { name: "Voting", path: "/voting" },
        { name: "Mchezo", path: "/mchezo" },
        { name: "Disputes", path: "/disputes" },
        { name: "Compliance", path: "/compliance", adminOnly: true },
        { name: "Audit Log", path: "/audit-log", adminOnly: true },
      ]
    },
    {
      title: "Settings",
      items: [
        { name: "Announcements", path: "/announcements", adminOnly: true },
        { name: "Group Settings", path: "/settings", adminOnly: true },
        { name: "My Profile", path: "/profile" },
      ]
    }
  ];

  const visibleGroups = navigationGroups.map(group => ({
    ...group,
    items: group.items.filter(item => !item.adminOnly || isAdmin)
  })).filter(group => group.items.length > 0);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  if (myRole === "pending") {
    return (
      <div className="grid min-h-dvh place-items-center p-4 bg-paper">
        <div className="panel w-full max-w-md p-8 text-center">
          <div className="text-5xl mb-4">⏳</div>
          <h1 className="font-serif text-2xl font-semibold mb-2">Waiting for approval</h1>
          <p className="text-muted mb-6 text-sm leading-relaxed">
            Your request to join has been sent. The treasurer needs to approve your membership before you can see the group's books.
          </p>
          <button onClick={handleLogout} className="btn btn-secondary w-full">Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] bg-paper">
      
      {/* Mobile header */}
      <div className="lg:hidden fixed top-0 w-full bg-paper/90 backdrop-blur border-b border-rule z-50 flex items-center justify-between px-4 h-16">
        <Link to="/dashboard" className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xl">C</div>
          <span className="font-serif text-lg font-semibold">Chama Ledger</span>
        </Link>
        <button 
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="btn btn-ghost btn-icon"
          aria-label="Open menu"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
        </button>
      </div>

      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-brand-950/55 z-40 lg:hidden animate-fade"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        fixed lg:sticky top-0 left-0 h-dvh w-[86%] max-w-xs lg:w-auto bg-surface border-r border-rule z-50 flex flex-col transition-transform duration-300 ease-in-out
        ${mobileMenuOpen ? "translate-x-0 animate-drawer" : "-translate-x-full lg:translate-x-0"}
      `}>
        <div className="h-16 flex items-center justify-between px-5 border-b border-rule shrink-0">
          <Link to="/dashboard" className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xl">C</div>
            <span className="font-serif text-lg font-semibold tracking-tight">Chama Ledger</span>
          </Link>
          <button 
            onClick={() => setMobileMenuOpen(false)} 
            className="btn btn-ghost btn-icon lg:hidden"
            aria-label="Close menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 shrink-0">
          <Link to="/pay" className="btn btn-primary w-full" onClick={() => setMobileMenuOpen(false)}>
            Pay via M-Pesa
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4 scrollbar-thin" aria-label="Main">
          {visibleGroups.map((group) => (
            <div key={group.title} className="mt-5 first:mt-3">
              <p className="px-3 pb-1.5 text-xs font-semibold text-muted">{group.title}</p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.path;
                  return (
                    <li key={item.name}>
                      <Link
                        to={item.path}
                        className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? "bg-brand-50 text-brand-800 font-semibold"
                            : "text-ink/80 hover:bg-brand-50/70 hover:text-ink"
                        }`}
                      >
                        {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-brand-600" aria-hidden="true" />}
                        {item.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-rule shrink-0">
          <div className="flex items-center gap-3 rounded-xl p-1.5">
            <div className="h-10 w-10 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center font-semibold uppercase">
              {user?.email?.charAt(0) || "U"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user?.full_name || "Member"}</p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
            </div>
            <button onClick={handleLogout} className="btn btn-ghost btn-icon" aria-label="Sign out" title="Sign out">
              <LogOut className="size-[1.1rem]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Content column */}
      <div className="flex flex-col min-w-0 pt-16 lg:pt-0">
        
        <header className="sticky top-0 z-30 h-16 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-10 border-b border-rule bg-paper/90 backdrop-blur shrink-0">
          <nav className="hidden sm:flex text-sm text-muted" aria-label="Breadcrumb">
            <ol className="inline-flex items-center gap-2">
              <li><Link to="/dashboard" className="hover:text-brand-700">Home</Link></li>
              {location.pathname !== "/dashboard" && (
                <li className="flex items-center gap-2">
                  <span className="text-muted/50">/</span>
                  <span className="font-medium text-ink capitalize">
                    {location.pathname.replace("/", "").replace("-", " ")}
                  </span>
                </li>
              )}
            </ol>
          </nav>

          <div className="flex items-center gap-2 ml-auto">
            <div className="relative">
              <button 
                onClick={() => setShowDropdown(!showDropdown)} 
                className="btn btn-ghost btn-icon relative"
                aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
              >
                <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger-600 px-1 text-[10px] font-bold text-white ring-2 ring-paper">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
              
              {showDropdown && (
                <div className="absolute right-0 top-full mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-surface shadow-pop ring-1 ring-rule z-50 animate-pop overflow-hidden">
                  <div className="px-4 py-3 border-b border-rule flex justify-between items-center">
                    <h2 className="font-serif text-base font-semibold">Notifications</h2>
                    <button onClick={() => setShowDropdown(false)} className="btn btn-ghost btn-icon" aria-label="Close">
                      <X className="size-4" />
                    </button>
                  </div>
                  <div className="max-h-[min(24rem,60dvh)] overflow-y-auto scrollbar-thin">
                    {notifications.length === 0 ? (
                      <div className="px-6 py-10 text-center">
                        <p className="text-sm font-semibold">You're all caught up</p>
                        <p className="mt-1 text-xs text-muted">Reminders and announcements will appear here.</p>
                      </div>
                    ) : (
                      <ul className="divide-y divide-rule">
                        {notifications.map(n => (
                          <li key={n.id}>
                            <button 
                              onClick={() => markAsRead(n.id)} 
                              className={`flex w-full gap-3 px-4 py-3 text-left transition ${!n.is_read ? "bg-brand-50/40" : ""}`}
                            >
                              <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.is_read ? "bg-transparent" : "bg-brand-500"}`} />
                              <span className="min-w-0 flex-1">
                                <span className={`block text-sm ${n.is_read ? "font-medium text-ink/80" : "font-semibold"}`}>{n.title}</span>
                                <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">{n.message}</span>
                                <span className="mt-1 block text-xs text-muted/80">{new Date(n.created_at).toLocaleDateString()}</span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-10">
          <div className="mx-auto w-full max-w-[1180px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}