import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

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
  const [form, setForm] = useState({ member_email: "", entry_type: "share", amount_minor: "", reference: "", notes: "" });
  const [message, setMessage] = useState("");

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
      setForm({ ...form, amount_minor: "", reference: "", notes: "" });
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
    <Layout>
      <h1 className="text-2xl font-bold mb-6">Contributions</h1>

      {role === "admin" && (
        <form onSubmit={submit} className="card mb-8 bg-gray-50">
          <h3 className="text-lg font-semibold mb-4">Record Cash Contribution</h3>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <select value={form.member_email} onChange={(e) => setForm({ ...form, member_email: e.target.value })} required className="input-field">
              <option value="">— Select member —</option>
              {members.map((m) => (
                <option key={m.id} value={m.user_email}>{m.user_full_name} ({m.user_email})</option>
              ))}
            </select>
            <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })} className="input-field">
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <input type="number" placeholder="Amount (Minor Units)" value={form.amount_minor} onChange={(e) => setForm({ ...form, amount_minor: e.target.value })} required className="input-field" />
            <input placeholder="Reference (optional)" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="input-field" />
            <button type="submit" className="btn-primary w-full">Record</button>
          </div>
          {message && <p className={`mt-2 text-sm ${message.startsWith("Error") ? "text-red-600" : "text-green-600"}`}>{message}</p>}
        </form>
      )}

      <div className="flex space-x-4 mb-4">
        <select value={filter.member} onChange={(e) => setFilter({ ...filter, member: e.target.value })} className="input-field w-64">
          <option value="">All members</option>
          {members.map((m) => <option key={m.id} value={m.user_email}>{m.user_full_name}</option>)}
        </select>
        <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })} className="input-field w-48">
          <option value="">All types</option>
          {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <button onClick={load} className="btn-secondary">Apply Filters</button>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="min-w-full divide-y divide-gray-300">
          <thead className="bg-gray-50">
            <tr>
              <th className="table-th">Date</th>
              <th className="table-th">Member</th>
              <th className="table-th">Type</th>
              <th className="table-th text-right">Amount</th>
              <th className="table-th">Status</th>
              {role === "admin" && <th className="table-th">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="table-td">{new Date(r.created_at).toLocaleDateString()}</td>
                <td className="table-td">{r.member_full_name || r.member_email}</td>
                <td className="table-td capitalize">{r.entry_type.replace('_', ' ')}</td>
                <td className={`table-td text-right font-medium ${r.amount_minor < 0 ? "text-red-600" : "text-green-600"}`}>{r.amount_display}</td>
                <td className="table-td capitalize">{r.status}</td>
                {role === "admin" && (
                  <td className="table-td">
                    {r.status === "confirmed" && r.method === "cash" && r.entry_type !== "reversal" && (
                      <button onClick={() => voidRow(r.id)} className="text-red-600 hover:text-red-900 text-sm font-medium">Void</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan="6" className="table-td text-center">No contributions found.</td></tr>}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}