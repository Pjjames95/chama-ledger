import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import ConfirmDialog from "../components/ConfirmDialog";
import { formatKES } from "../utils";
import { useToast } from "../ToastContext";

export default function Members() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  
  const [exitTarget, setExitTarget] = useState(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [exitData, setExitData] = useState({ method: "cash", code: "", notes: "" });
  const { showToast } = useToast();

  const load = () => {
    setLoading(true);
    api.get("/members/summary/")
      .then((r) => {
        if (Array.isArray(r.data)) {
          setRows(r.data);
        } else {
          console.error("Expected an array, got:", r.data);
          setRows([]);
        }
        setError("");
      })
      .catch((err) => {
        console.error("API Error:", err);
        setError(err.response?.data?.detail || "Failed to load members.");
      })
      .finally(() => {
        setLoading(false);
      });
  };
  
  useEffect(() => {
    load();
  }, []);

  const downloadGroupStatement = async () => {
    const res = await api.get("/statements/group/", { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = "group_statement.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const triggerExit = (email) => {
    setExitTarget(email);
  };

  const confirmExit = async () => {
    try {
      await api.post(`/members/${exitTarget}/exit/`, exitData);
      showToast("Member exited and settled successfully.", "success");
      setShowConfirm(false);
      setExitTarget(null);
      setExitData({ method: "cash", code: "", notes: "" });
      load();
    } catch (err) {
      showToast("Failed: " + JSON.stringify(err.response?.data || err.message), "error");
    }
  };

  const toggleSuspension = async (email, currentStatus) => {
    const newStatus = currentStatus === "suspended" ? "active" : "suspended";
    const action = newStatus === "suspended" ? "Suspend" : "Activate";
    if(!window.confirm(`Are you sure you want to ${action.toLowerCase()} this member?`)) return;
    
    try {
      await api.post(`/members/${email}/status/`, { status: newStatus });
      showToast(`Member ${action.toLowerCase()}d successfully.`, "success");
      load();
    } catch (err) {
      showToast("Failed to update status.", "error");
    }
  };

  if (loading) return <Layout><p className="p-8">Loading members...</p></Layout>;
  if (error) return <Layout><p className="text-red-600 bg-red-50 p-4 rounded m-8">{error}</p></Layout>;

  return (
    <Layout>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Members</h1>
          <p className="text-gray-500 mt-1">Manage your chama's members and their status.</p>
        </div>
        <button onClick={downloadGroupStatement} className="btn-secondary">Download Group Statement (CSV)</button>
      </div>

      <div className="table-wrapper">
        <table className="table-base">
          <thead>
            <tr>
              <th className="table-th">Member Details</th>
              <th className="table-th">Role</th>
              <th className="table-th">Status</th>
              <th className="table-th text-right">Savings</th>
              <th className="table-th text-center">Active Loans</th>
              <th className="table-th text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((m) => (
              <tr key={m.email} className="hover:bg-gray-50/50 transition-colors">
                <td className="table-td">
                  <div className="font-medium text-gray-900">{m.full_name || m.email}</div>
                  <div className="text-gray-500 text-xs">{m.email}</div>
                </td>
                <td className="table-td">
                  <span className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium capitalize ${m.role === 'admin' ? 'bg-purple-50 text-purple-700' : 'bg-gray-100 text-gray-600'}`}>
                    {m.role}
                  </span>
                </td>
                <td className="table-td">
                  <span className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium capitalize ${m.status === 'suspended' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                    {m.status || "active"}
                  </span>
                </td>
                <td className="table-td text-right font-semibold text-gray-900 money-text">
                  {formatKES(m.savings_minor || 0)}
                </td>
                <td className="table-td text-center">
                  <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-gray-100 text-xs font-bold text-gray-700">
                    {m.active_loans || 0}
                  </span>
                </td>
                <td className="table-td text-right space-x-3">
                  <button onClick={() => window.open(`/api/statements/member/${m.email}/`)} className="text-brand-600 hover:text-brand-900 text-sm font-medium">Statement</button>
                  {m.role !== "admin" && (
                    <>
                      <button onClick={() => toggleSuspension(m.email, m.status || "active")} className="text-yellow-600 hover:text-yellow-800 text-sm font-medium">
                        {m.status === "suspended" ? "Activate" : "Suspend"}
                      </button>
                      <button onClick={() => triggerExit(m.email)} className="text-red-600 hover:text-red-900 text-sm font-medium">Exit</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan="6" className="table-td text-center py-8 text-gray-500">
                  No members found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Exit Modal (Form) */}
      {exitTarget && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="card max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-1">Exit Member</h3>
            <p className="text-sm text-gray-500 mb-6">{exitTarget}</p>
            
            <div className="space-y-4">
              <div>
                <label className="form-label">Settlement Method</label>
                <select className="input-field" value={exitData.method} onChange={e => setExitData({...exitData, method: e.target.value})}>
                  <option value="cash">Cash</option>
                  <option value="mpesa">M-Pesa</option>
                  <option value="offset">Offset (Savings cleared debt)</option>
                </select>
              </div>
              {exitData.method === "mpesa" && (
                <div>
                  <label className="form-label">M-Pesa Transaction Code</label>
                  <input className="input-field" placeholder="e.g. QK43XXXX" value={exitData.code} onChange={e => setExitData({...exitData, code: e.target.value})} />
                </div>
              )}
              <div>
                <label className="form-label">Notes</label>
                <input className="input-field" placeholder="Optional notes" value={exitData.notes} onChange={e => setExitData({...exitData, notes: e.target.value})} />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-8">
              <button onClick={() => setExitTarget(null)} className="btn-secondary">Cancel</button>
              <button onClick={() => setShowConfirm(true)} className="btn-danger">Proceed to Exit</button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      <ConfirmDialog 
        isOpen={showConfirm}
        title="Confirm Member Exit"
        message={`Are you sure you want to exit ${exitTarget}? Their savings will be settled, and they will lose access to the app. This action cannot be undone.`}
        confirmText="Yes, Exit Member"
        onCancel={() => setShowConfirm(false)}
        onConfirm={confirmExit}
      />
    </Layout>
  );
}