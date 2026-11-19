import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

export default function Settings() {
  const [group, setGroup] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [logs, setLogs] = useState([]);
  const [form, setForm] = useState({});
  const [message, setMessage] = useState("");
  const { logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/group/").then((res) => {
      setGroup(res.data.group);
      setMyRole(res.data.my_role);
      setForm(res.data.group);
    });
    api.get("/group/settings/logs/").then((res) => setLogs(res.data)).catch(() => {});
  }, []);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSave = async () => {
    setMessage("");
    try {
      const res = await api.patch("/group/settings/", form);
      setGroup(res.data);
      const logsRes = await api.get("/group/settings/logs/");
      setLogs(logsRes.data);
      setMessage("Settings saved.");
    } catch (err) {
      setMessage("Save failed: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  if (!group) return <p style={{ fontFamily: "sans-serif", padding: 24 }}>Loading...</p>;

  const isAdmin = myRole === "admin";

  return (
    <div style={{ maxWidth: 720, margin: "40px auto", fontFamily: "sans-serif" }}>
      <button onClick={() => navigate("/dashboard")}>← Dashboard</button>
      <h2>{group.name} — Settings</h2>
      <p>Your role: <strong>{myRole}</strong></p>
      {message && <p style={{ color: "green" }}>{message}</p>}

      <table cellPadding={8} style={{ borderCollapse: "collapse", width: "100%" }}>
        <tbody>
          <tr><td>Name</td><td><input name="name" value={form.name || ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Monthly contribution (minor units)</td><td><input type="number" name="monthly_contribution_minor" value={form.monthly_contribution_minor ?? ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Welfare fee (minor units)</td><td><input type="number" name="welfare_fee_minor" value={form.welfare_fee_minor ?? ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Fine amount (minor units)</td><td><input type="number" name="fine_amount_minor" value={form.fine_amount_minor ?? ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Loan interest rate (%)</td><td><input type="number" step="0.01" name="loan_interest_rate" value={form.loan_interest_rate ?? ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Loan interest type</td><td>
            <select name="loan_interest_type" value={form.loan_interest_type || "reducing"} onChange={handleChange} disabled={!isAdmin}>
              <option value="reducing">Reducing balance</option>
              <option value="flat">Flat per month</option>
            </select>
          </td></tr>
          <tr><td>Penalty rate (%)</td><td><input type="number" step="0.01" name="penalty_rate" value={form.penalty_rate ?? ""} onChange={handleChange} disabled={!isAdmin} /></td></tr>
          <tr><td>Repayment frequency</td><td>
            <select name="repayment_frequency" value={form.repayment_frequency || "monthly"} onChange={handleChange} disabled={!isAdmin}>
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
            </select>
          </td></tr>
        </tbody>
      </table>

      {isAdmin && <button onClick={handleSave} style={{ marginTop: 16 }}>Save settings</button>}

      {isAdmin && (
        <>
          <h3 style={{ marginTop: 32 }}>Recent settings changes</h3>
          <table cellPadding={6} style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #ccc" }}>
                <th align="left">When</th><th align="left">By</th><th align="left">Field</th><th align="left">Old</th><th align="left">New</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{new Date(log.changed_at).toLocaleString()}</td>
                  <td>{log.changed_by_email}</td>
                  <td>{log.field_name}</td>
                  <td>{log.old_value}</td>
                  <td>{log.new_value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div style={{ marginTop: 24 }}>
        <button onClick={async () => { try { await api.post("/auth/logout/"); } catch (_) {} logout(); navigate("/login"); }}>Logout</button>
      </div>
    </div>
  );
}