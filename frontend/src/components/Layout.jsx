import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import api from "../api";
import { useEffect, useState } from "react";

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
    // 2-hour inactivity timeout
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

  // Block pending users from viewing the app
  if (myRole === "pending") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="card max-w-md w-full text-center">
          <div className="text-5xl mb-4">⏳</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Awaiting Approval</h1>
          <p className="text-gray-500 mb-6">Your membership is pending. Please wait for the treasurer to approve your account.</p>
          <button onClick={handleLogout} className="btn-primary w-full">Sign Out</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-gray-50">
      
      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 w-full bg-white border-b border-gray-200 z-50 flex items-center justify-between px-4 h-16">
        <Link to="/dashboard" className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xl">C</div>
          <span className="text-lg font-bold text-gray-900">Chama Ledger</span>
        </Link>
        <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2 text-gray-500 hover:bg-gray-100 rounded-md">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-gray-900/50 z-40 lg:hidden backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)}></div>
      )}

      <aside className={`fixed lg:static top-0 left-0 h-screen w-72 bg-white border-r border-gray-200 z-50 flex flex-col transition-transform duration-300 ease-in-out ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="h-16 flex items-center px-6 border-b border-gray-200 shrink-0 hidden lg:flex">
          <Link to="/dashboard" className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xl">C</div>
            <span className="text-xl font-bold text-gray-900 tracking-tight">Chama Ledger</span>
          </Link>
        </div>
        
        <div className="h-16 flex items-center justify-between px-6 border-b border-gray-200 shrink-0 lg:hidden">
          <span className="text-lg font-bold text-gray-900">Menu</span>
          <button onClick={() => setMobileMenuOpen(false)} className="text-gray-500">
             <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              <h3 className="px-3 text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">{group.title}</h3>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.path;
                  return (
                    <li key={item.name}>
                      <Link
                        to={item.path}
                        className={`flex items-center px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          isActive ? "bg-brand-50 text-brand-700" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                        }`}
                      >
                        {item.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-gray-200 shrink-0">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-600 font-bold uppercase">
              {user?.email?.charAt(0) || "U"}
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-medium text-gray-900 truncate">{user?.full_name || "User"}</p>
              <p className="text-xs text-gray-500 truncate">{user?.email}</p>
            </div>
          </div>
          <button onClick={handleLogout} className="w-full flex justify-center items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-colors">
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 pt-16 lg:pt-0">
        <header className="bg-white border-b border-gray-200 h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8 shrink-0">
          <div className="flex items-center">
            <nav className="hidden sm:flex text-sm text-gray-500">
              <ol className="inline-flex items-center space-x-2">
                <li><Link to="/dashboard" className="hover:text-brand-600">Home</Link></li>
                {location.pathname !== "/dashboard" && (
                  <li className="flex items-center">
                    <span className="mx-2 text-gray-400">/</span>
                    <span className="font-medium text-gray-800 capitalize">{location.pathname.replace("/", "").replace("-", " ")}</span>
                  </li>
                )}
              </ol>
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative">
              <button onClick={() => setShowDropdown(!showDropdown)} className="text-gray-500 hover:text-gray-900 relative p-2 rounded-full hover:bg-gray-100 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 bg-red-500 text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center animate-pulse">{unreadCount}</span>
                )}
              </button>
              
              {showDropdown && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-lg py-1 ring-1 ring-black ring-opacity-5 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 text-sm font-semibold text-gray-800 bg-gray-50 flex justify-between items-center">
                    <span>Notifications</span>
                    <button onClick={() => setShowDropdown(false)} className="text-gray-400 hover:text-gray-600">✕</button>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-sm text-gray-500 text-center flex flex-col items-center">
                         <span className="text-2xl mb-2">📭</span>
                         No notifications yet
                      </div>
                    ) : (
                      notifications.map(n => (
                        <div key={n.id} className={`px-4 py-3 border-b border-gray-50 text-sm flex justify-between items-start transition-colors ${n.is_read ? 'bg-white opacity-60' : 'bg-brand-50/30'}`}>
                          <div className="pr-2">
                            <p className="font-semibold text-gray-900">{n.title}</p>
                            <p className="text-gray-600 mt-1 line-clamp-2">{n.message}</p>
                            <p className="text-xs text-gray-400 mt-2">{new Date(n.created_at).toLocaleDateString()}</p>
                          </div>
                          {!n.is_read && (
                            <button onClick={() => markAsRead(n.id)} className="text-xs text-brand-600 hover:text-brand-800 font-medium whitespace-nowrap bg-brand-50 hover:bg-brand-100 px-2 py-1 rounded">
                              Mark Read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-[1600px] mx-auto animate-in fade-in slide-in-from-bottom-4 duration-500">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}