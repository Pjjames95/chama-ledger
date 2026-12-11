import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";

// Public Pages
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import NotFound from "./pages/NotFound";
import ChangePassword from "./pages/ChangePassword";
import PendingApproval from "./pages/PendingApproval";

// Core Pages
import Dashboard from "./pages/Dashboard";
import Contributions from "./pages/Contributions";
import Loans from "./pages/Loans";
import Journal from "./pages/Journal";
import Settings from "./pages/Settings";
import Profile from "./pages/Profile";
import PayNow from "./pages/PayNow";

// Additional Modules
import Members from "./pages/Members";
import Compliance from "./pages/Compliance";
import MyObligations from "./pages/MyObligations";
import Reconciliation from "./pages/Reconciliation";
import Investments from "./pages/Investments";
import Mchezo from "./pages/Mchezo";
import Meetings from "./pages/Meetings";
import Voting from "./pages/Voting";
import Disputes from "./pages/Disputes";
import Budgets from "./pages/Budgets";
import Analytics from "./pages/Analytics";
import Approvals from "./pages/Approvals";
import AuditLog from "./pages/AuditLog";
import Announcements from "./pages/Announcements";
import Suspended from "./pages/Suspended";

function ProtectedRoute({ children }) {
  const { token, user } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  if (user?.must_change_password && window.location.pathname !== "/change-password") {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}

function PublicOnlyRoute({ children }) {
  const { token } = useAuth();
  if (token) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PublicOnlyRoute><Landing /></PublicOnlyRoute>} />
          <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
          <Route path="/register" element={<PublicOnlyRoute><Register /></PublicOnlyRoute>} />
          <Route path="/suspended" element={<Suspended />} />

          <Route path="/change-password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          
          <Route path="/contributions" element={<ProtectedRoute><Contributions /></ProtectedRoute>} />
          <Route path="/loans" element={<ProtectedRoute><Loans /></ProtectedRoute>} />
          <Route path="/pay" element={<ProtectedRoute><PayNow /></ProtectedRoute>} />
          <Route path="/journal" element={<ProtectedRoute><Journal /></ProtectedRoute>} />
          <Route path="/investments" element={<ProtectedRoute><Investments /></ProtectedRoute>} />
          <Route path="/my-obligations" element={<ProtectedRoute><MyObligations /></ProtectedRoute>} />
          
          <Route path="/meetings" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
          <Route path="/voting" element={<ProtectedRoute><Voting /></ProtectedRoute>} />
          <Route path="/disputes" element={<ProtectedRoute><Disputes /></ProtectedRoute>} />
          <Route path="/mchezo" element={<ProtectedRoute><Mchezo /></ProtectedRoute>} />
          
          <Route path="/members" element={<ProtectedRoute><Members /></ProtectedRoute>} />
          <Route path="/compliance" element={<ProtectedRoute><Compliance /></ProtectedRoute>} />
          <Route path="/reconciliation" element={<ProtectedRoute><Reconciliation /></ProtectedRoute>} />
          <Route path="/budgets" element={<ProtectedRoute><Budgets /></ProtectedRoute>} />
          <Route path="/analytics" element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
          <Route path="/approvals" element={<ProtectedRoute><Approvals /></ProtectedRoute>} />
          <Route path="/audit-log" element={<ProtectedRoute><AuditLog /></ProtectedRoute>} />
          <Route path="/announcements" element={<ProtectedRoute><Announcements /></ProtectedRoute>}/>
          <Route path="/pending-approval" element={<PendingApproval />} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}