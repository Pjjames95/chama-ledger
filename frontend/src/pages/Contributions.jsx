import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import ConfirmDialog from "../components/ConfirmDialog";
import Receipt from "../components/Receipt";
import { useToast } from "../ToastContext";
import { toMinorUnits } from "../utils";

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
  
  // UI States
  const [loading, setLoading] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null); 
  const [showVoidConfirm, setShowVoidConfirm] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  
  const { showToast } = useToast();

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
    setLoading(true);
    try {
      const payload = { ...form, amount_minor: toMinorUnits(form.amount_minor) };
      const res = await api.post("/contributions/cash/", payload);
      showToast(`Recorded ${res.data.entry_type} successfully.`, "success");
      setForm({ ...form, amount_minor: "", reference: "", notes: "" });
      load();
    } catch (err) {
      showToast("Failed to record contribution.", "error");
    } finally {
      setLoading(false);
    }
  };

  const confirmVoid = async () => {
    try {
      await api.post(`/contributions/${voidTarget}/void/`, { reason: "Voided by admin" });
      showToast("Entry voided successfully.", "success");
      setShowVoidConfirm(false);
      setVoidTarget(null);
      load();
    } catch (err) {
      showToast("Failed to void entry.", "error");
    }
  };

  const clearFilters = () => {
    setFilter({ member: "", type: "" });
    api.get("/contributions/").then((res) => setRows(res.data));
  };

  return (
    <Layout>
      {selectedReceipt && (
        <Receipt data={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
      )}

      <div className="mb-6">
        <h1 className="text-2xl font-bold">Contributions</h1>
        <p className="text-gray-500 mt-1">Record and manage group member contributions.</p>
      </div>

      {role === "admin" && (
        <div className="card mb-8 bg-gray-50/50 border border-gray-100">
          <h2 className="text-lg font-semibold mb-4">Record Cash Contribution</h2>
          <form onSubmit={submit}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              {/* Left Column */}
              <div className="space-y-4">
                <div>
                  <label className="form-label">Member</label>
                  <select value={form.member_email} onChange={(e) => setForm({ ...form, member_email: e.target.value })} required className="input-field">
                    <option value="">— Select member —</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.user_email}>{m.user_full_name} ({m.user_email})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Contribution Type</label>
                  <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })} className="input-field">
                    {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <div>
                  <label className="form-label">Amount (KES)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-gray-500 font-medium">KES</span>
                    <input type="number" step="0.01" placeholder="0.00" value={form.amount_minor} onChange={(e) => setForm({ ...form, amount_minor: e.target.value })} required className="input-field pl-12 font-medium text-lg" />
                  </div>
                </div>
                <div>
                  <label className="form-label">Reference (Optional)</label>
                  <input placeholder="e.g. M-Pesa Code" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className="input-field" />
                </div>
              </div>
            </div>
            
            <div className="flex justify-end border-t border-gray-200 pt-4">
              <button type="submit" disabled={loading} className="btn btn-primary min-w-[140px]">
                {loading ? "Recording..." : "Record Contribution"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-4 gap-4 bg-white p-4 rounded-xl ring-1 ring-gray-900/5 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
          <div className="w-full sm:w-56">
            <label className="form-label">Member</label>
            <select value={filter.member} onChange={(e) => setFilter({ ...filter, member: e.target.value })} className="input-field">
              <option value="">All members</option>
              {members.map((m) => <option key={m.id} value={m.user_email}>{m.user_full_name}</option>)}
            </select>
          </div>
          <div className="w-full sm:w-44">
            <label className="form-label">Type</label>
            <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })} className="input-field">
              <option value="">All types</option>
              {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button onClick={clearFilters} className="btn btn-secondary flex-1 sm:flex-none">Clear</button>
          <button onClick={load} className="btn btn-primary flex-1 sm:flex-none">Apply Filters</button>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="table-base">
          <thead>
            <tr>
              <th className="table-th">Date</th>
              <th className="table-th">Member</th>
              <th className="table-th">Type</th>
              <th className="table-th text-right">Amount</th>
              <th className="table-th">Status</th>
              <th className="table-th text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-gray-50/50 transition-colors">
                <td className="table-td whitespace-nowrap">{new Date(r.created_at).toLocaleDateString()}</td>
                <td className="table-td font-medium text-gray-900">
                  {r.member_full_name || r.member_email}
                </td>
                <td className="table-td capitalize">{r.entry_type.replace('_', ' ')}</td>
                <td className={`table-td text-right font-semibold money-text ${r.amount_minor < 0 ? "text-red-600" : "text-gray-900"}`}>
                  {r.amount_display}
                </td>
                <td className="table-td"><StatusBadge status={r.status} /></td>
                <td className="table-td text-right space-x-3">
                  {/* Receipt Button for Successful STK Payments */}
                  {r.status === "confirmed" && r.method === "stk" && (
                    <button 
                      onClick={() => setSelectedReceipt(r)} 
                      className="text-brand-600 hover:text-brand-900 text-sm font-medium"
                    >
                      Receipt
                    </button>
                  )}
                  
                  {/* Void Button for Admins on Cash entries */}
                  {role === "admin" && r.status === "confirmed" && r.method === "cash" && r.entry_type !== "reversal" && (
                    <button 
                      onClick={() => { setVoidTarget(r.id); setShowVoidConfirm(true); }} 
                      className="text-red-600 hover:text-red-800 text-sm font-medium"
                    >
                      Void
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan="6" className="table-td text-center py-8 text-gray-500">
                  No contributions found matching your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Void Confirmation Modal */}
      <ConfirmDialog 
        isOpen={showVoidConfirm}
        title="Void Contribution"
        message="Are you sure you want to void this entry? This will create a reversing journal entry and cannot be undone."
        confirmText="Void Entry"
        onCancel={() => { setShowVoidConfirm(false); setVoidTarget(null); }}
        onConfirm={confirmVoid}
      />
    </Layout>
  );
}