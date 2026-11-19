import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

export default function Dashboard() {
  const [group, setGroup] = useState(null);
  const [totals, setTotals] = useState(null);
  const [mine, setMine] = useState([]);
  const [balance, setBalance] = useState(null);
  const [activity, setActivity] = useState([]);
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/group/").then((res) => setGroup(res.data));
    api.get("/group/totals/").then((res) => setTotals(res.data));
    api.get("/contributions/mine/").then((res) => setMine(res.data));
    api.get("/activity/?limit=10").then((res) => setActivity(res.data));
  }, []);

  useEffect(() => {
    if (user?.email) {
      api.get(`/balance/${user.email}/`).then((res) => setBalance(res.data)).catch(() => {});
    }
  }, [user]);

  const handleLogout = async () => {
    try { await api.post("/auth/logout/"); } catch (_) {}
    logout();
    navigate("/login");
  };

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <div style={{ maxWidth: 800, margin: "40px auto", fontFamily: "sans-serif" }}>
      <h2>Dashboard</h2>
      {group && <p>{group.group.name} — <strong>{group.my_role}</strong></p>}

      {balance && (
        <p>My savings: <strong>{ksh(balance.savings_minor)}</strong></p>
      )}

      {totals && group?.my_role === "admin" && (
        <div style={{ border: "1px solid #ddd", padding: 12, marginBottom: 16 }}>
          <h3>Group totals</h3>
          <p>Cash on hand: <strong>{ksh(totals.cash_on_hand_minor)}</strong></p>
          <p>Outstanding loans: <strong>{ksh(totals.outstanding_loans_minor)}</strong></p>
          <p>Total shares: <strong>{ksh(totals.total_shares_minor)}</strong></p>
          <p>Total welfare: <strong>{ksh(totals.total_welfare_minor)}</strong></p>
        </div>
      )}

      <h3>My recent contributions</h3>
      <ul style={{ fontSize: 14 }}>
        {mine.slice(0, 5).map((c) => (
          <li key={c.id}>{c.entry_type}: <span style={{ color: c.amount_minor < 0 ? "crimson" : "green" }}>{c.amount_display}</span> — {new Date(c.created_at).toLocaleDateString()}</li>
        ))}
        {mine.length === 0 && <li>No contributions yet.</li>}
      </ul>

      <h3>Recent activity</h3>
      <ul style={{ fontSize: 13 }}>
        {activity.map((a) => (
          <li key={a.id}>
            {a.member_email || "-"} · {a.entry_type} · {a.amount_display} · {new Date(a.created_at).toLocaleString()}
          </li>
        ))}
      </ul>

      <button onClick={() => navigate("/contributions")}>Contributions</button>{" "}
      <button onClick={() => navigate("/journal")}>Journal</button>{" "}
      <button onClick={() => navigate("/settings")}>Settings</button>{" "}
      <button onClick={() => navigate("/loans")}>Loans</button>{" "}
      <button onClick={() => navigate("/pay")}>Pay now</button>{" "}
      <button onClick={() => navigate("/register")}>Register member</button>{" "}
      <button onClick={() => navigate("/dashboard")}>Refresh</button>{" "}
      <br /><br />
      <button onClick={handleLogout}>Logout</button>
    </div>
  );
}