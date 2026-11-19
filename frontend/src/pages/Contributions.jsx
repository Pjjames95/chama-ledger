import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

const TYPES = [
  { value: "share", label: "Share" },
  { value: "welfare", label: "Welfare" },
  { value: "fine", label: "Fine" },
  { value: "mchezo", label: "Mchezo payout" },
];

export default function Contributions() {
  const [rows, setRows] = useState([]);
  const [members, setMembers] = useState([]);
  const [role, setRole] = useState(null);
  const [filter, setFilter] = useState({ member: "", type: "" });
  const [form, setForm] = useState({ member_email: "", entry_type: "share", amount_minor: 0, reference: "", notes: "" });
  const [message, setMessage] = useState("");
  const navigate = useNavigate();

  const load = () => {
    const params = new URLSearchParams();
    if (filter.member) params.append("member", filter.member);
    if (filter.type) params.append("type", filter.type);
    api.get(`/contributions/?${params.toString()}`).then((res) => setRows(res.data));
  };

  useEffect(() => {
    api.get("/group/").then((res) => setRole(res.data.my_role));
    api.get("/group/members/").then((res) => setMembers(res.data));
    load();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      const payload = { ...form, amount_minor: Number(form.amount_minor) };
      const res = await api.post("/contributions/cash/", payload);
      setMessage(`Recorded: ${res.data.entry_type} ${res.data.amount_display}`);
      setForm({ ...form, amount_minor: 0, reference: "", notes: "" });
      load();
    } catch (err) {
      setMessage("Error: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  const voidRow = async (id) => {
    const reason = prompt("Reason for voiding this entry?");
    if (!reason) return;
    try {
      await api.post(`/contributions/${id}/void/`, { reason });
      load();
    } catch (err) {
      alert("Void failed: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  return (
    <div style={{ maxWidth: 1000, margin: "40px auto", fontFamily: "sans-serif" }}>
      <button onClick={() => navigate("/dashboard")}>← Dashboard</button>
      <h2>Contributions</h2>

      {role === "admin" && (
        <form onSubmit={submit} style={{ border: "1px solid #ddd", padding: 12, marginBottom: 16 }}>
          <h3>Record cash contribution</h3>
          <select value={form.member_email} onChange={(e) => setForm({ ...form, member_email: e.target.value })} required>
            <option value="">— Select member —</option>
            {members.map((m) => (
              <option key={m.id} value={m.user_email}>{m.user_full_name} ({m.user_email})</option>
            ))}
          </select>{" "}
          <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>{" "}
          <input type="number" placeholder="Amount (minor units)" value={form.amount_minor}
                 onChange={(e) => setForm({ ...form, amount_minor: e.target.value })} required style={{ width: 160 }} />{" "}
          <input placeholder="Reference (optional)" value={form.reference}
                 onChange={(e) => setForm({ ...form, reference: e.target.value })} />{" "}
          <input placeholder="Notes" value={form.notes}
                 onChange={(e) => setForm({ ...form, notes: e.target.value })} />{" "}
          <button type="submit">Record</button>
          {message && <p style={{ color: message.startsWith("Error") ? "crimson" : "green" }}>{message}</p>}
        </form>
      )}

      <div style={{ marginBottom: 12 }}>
        <select value={filter.member} onChange={(e) => setFilter({ ...filter, member: e.target.value })}>
          <option value="">All members</option>
          {members.map((m) => <option key={m.id} value={m.user_email}>{m.user_full_name}</option>)}
        </select>{" "}
        <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>{" "}
        <button onClick={load}>Apply</button>
      </div>

      <table cellPadding={6} style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #ccc" }}>
            <th align="left">When</th>
            <th align="left">Member</th>
            <th align="left">Type</th>
            <th align="right">Amount (KES)</th>
            <th align="left">Status</th>
            <th align="left">By</th>
            {role === "admin" && <th>Action</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{new Date(r.created_at).toLocaleString()}</td>
              <td>{r.member_full_name || r.member_email}</td>
              <td>{r.entry_type}</td>
              <td align="right" style={{ color: r.amount_minor < 0 ? "crimson" : "green" }}>{r.amount_display}</td>
              <td>{r.status}</td>
              <td>{r.created_by_email}</td>
              {role === "admin" && (
                <td>
                  {r.status === "confirmed" && r.method === "cash" && r.entry_type !== "reversal" && (
                    <button onClick={() => voidRow(r.id)}>Void</button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}