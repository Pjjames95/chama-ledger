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

  const fetchNotifications = () => {
    api.get("/notifications/").then(res => setNotifications(res.data)).catch(() => {});
  };

  useEffect(() => {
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

  const navItems = [
    { name: "Dashboard", path: "/dashboard" },
    { name: "Contributions", path: "/contributions" },
    { name: "My Obligations", path: "/my-obligations" },
    { name: "Compliance", path: "/compliance" },
    { name: "Loans", path: "/loans" },
    { name: "Investments", path: "/investments" },
    { name: "Journal", path: "/journal" },
  ];

  if (user?.is_staff || user?.role === "admin") {
    navItems.push(
      { name: "Members", path: "/members" },
      { name: "Compliance", path: "/compliance" },
      { name: "Reconciliation", path: "/reconciliation" },
      { name: "Mchezo", path: "/mchezo" },
      { name: "Announcements", path: "/announcements" },
      { name: "Settings", path: "/settings" }
    );
  } else {
    navItems.push({ name: "Mchezo", path: "/mchezo" });
  }

  const unreadCount = notifications.filter(n => !n.is_read).length;
  const currentPage = navItems.find(item => item.path === location.pathname)?.name || "Page";

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm backdrop-blur-md bg-white/90">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 justify-between items-center">
            <div className="flex items-center space-x-8">
              <Link to="/dashboard" className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-xl">C</div>
                <span className="text-xl font-bold text-gray-900 tracking-tight hidden sm:block">Chama Ledger</span>
              </Link>
              <div className="hidden md:flex space-x-1">
                {navItems.map((item) => (
                  <Link
                    key={item.name}
                    to={item.path}
                    className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                      location.pathname === item.path
                        ? "bg-brand-50 text-brand-700"
                        : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
            </div>
            
            <div className="flex items-center space-x-4">
              <div className="relative">
                <button 
                  onClick={() => setShowDropdown(!showDropdown)} 
                  className="text-gray-500 hover:text-gray-900 relative p-2 rounded-full hover:bg-gray-100 transition-colors"
                  aria-label="Notifications"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 bg-danger-500 text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center animate-pulse">
                      {unreadCount}
                    </span>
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
                              <button 
                                onClick={() => markAsRead(n.id)}
                                className="text-xs text-brand-600 hover:text-brand-800 font-medium whitespace-nowrap bg-brand-50 hover:bg-brand-100 px-2 py-1 rounded"
                              >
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

              <div className="hidden md:flex items-center space-x-4 border-l border-gray-200 pl-4">
                <Link to="/profile" className="text-sm font-medium text-gray-700 hover:text-brand-600 transition-colors">
                  My Profile
                </Link>
                <button onClick={handleLogout} className="text-sm font-medium text-red-600 hover:text-red-700 transition-colors">
                  Logout
                </button>
              </div>

              <button 
                className="md:hidden p-2 rounded-md text-gray-500 hover:bg-gray-100"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
              </button>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-gray-100 bg-white absolute w-full shadow-lg">
            <div className="px-2 pt-2 pb-3 space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.name}
                  to={item.path}
                  className={`block px-3 py-2 rounded-md text-base font-medium ${
                    location.pathname === item.path
                      ? "bg-brand-50 text-brand-700"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {item.name}
                </Link>
              ))}
              <div className="border-t border-gray-200 mt-2 pt-2">
                <Link to="/profile" className="block px-3 py-2 rounded-md text-base font-medium text-gray-700 hover:bg-gray-50">Profile</Link>
                <button onClick={handleLogout} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-red-600 hover:bg-red-50">Logout</button>
              </div>
            </div>
          </div>
        )}
      </nav>

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <nav className="flex mb-6 text-sm text-gray-500" aria-label="Breadcrumb">
          <ol className="inline-flex items-center space-x-1 md:space-x-3">
            <li className="inline-flex items-center">
              <Link to="/dashboard" className="hover:text-brand-600 transition-colors">Home</Link>
            </li>
            {location.pathname !== "/dashboard" && (
              <li>
                <div className="flex items-center">
                  <svg className="w-3 h-3 text-gray-400 mx-1" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 6 10"><path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="m1 9 4-4-4-4"/></svg>
                  <span className="ml-1 md:ml-2 font-medium text-gray-700">{currentPage}</span>
                </div>
              </li>
            )}
          </ol>
        </nav>

        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          {children}
        </div>
      </main>
    </div>
  );
}