import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { formatKES, toMinorUnits } from "../utils";
import { useToast } from "../ToastContext";

export default function Investments() {
  const [investments, setInvestments] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ current_value_minor: "", total_income_minor: "", total_expenses_minor: "" });
  const { showToast } = useToast();

  const fetchInvestments = () => {
    api.get("/investments/").then(r => {
      setInvestments(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    api.get("/group/").then(r => setRole(r.data.my_role)).catch(() => {});
    fetchInvestments();
  }, []);

  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      await api.patch(`/investments/${editTarget.id}/`, {
        current_value_minor: toMinorUnits(editForm.current_value_minor),
        total_income_minor: toMinorUnits(editForm.total_income_minor),
        total_expenses_minor: toMinorUnits(editForm.total_expenses_minor),
      });
      showToast("Asset updated successfully.", "success");
      setEditTarget(null);
      fetchInvestments();
    } catch (err) {
      showToast("Failed to update asset.", "error");
    }
  };

  const openEdit = (inv) => {
    setEditTarget(inv);
    setEditForm({
      current_value_minor: inv.current_value_minor / 100,
      total_income_minor: inv.total_income_minor / 100,
      total_expenses_minor: inv.total_expenses_minor / 100,
    });
  };

  if (loading) return <Layout><p>Loading assets...</p></Layout>;

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Group Investments & Assets</h1>
        <p className="text-gray-500 mt-1">Track the performance and ROI of group-owned properties.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {investments.map(inv => (
          <div key={inv.id} className="card p-0 overflow-hidden flex flex-col group hover:shadow-lg transition-all">
            <div className="h-48 w-full bg-gray-100 relative overflow-hidden">
              <img 
                src={inv.image ? `http://127.0.0.1:8000${inv.image}` : "https://placehold.co/600x400/f3f4f6/9ca3af?text=No+Image"} 
                alt={inv.title} 
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                onError={(e) => { e.target.src = "https://placehold.co/600x400/f3f4f6/9ca3af?text=Image+Unavailable"; }}
              />
            </div>

            <div className="p-6 flex flex-col flex-1">
              <h3 className="text-lg font-bold text-gray-900 mb-1">{inv.title}</h3>
              <p className="text-sm text-gray-500 flex-1 mb-4 line-clamp-2">{inv.description || "No description provided."}</p>
              
              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Purchase Price</span>
                  <span className="font-semibold text-gray-900 money-text">{formatKES(inv.purchase_price_minor)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Current Value</span>
                  <span className="font-semibold text-gray-900 money-text">{formatKES(inv.current_value_minor)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Net Income</span>
                  <span className={`font-semibold money-text ${inv.net_income_minor > 0 ? "text-green-600" : "text-red-600"}`}>
                    {formatKES(inv.net_income_minor)}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-gray-100 flex justify-between items-center">
                <div>
                  <p className="text-xs text-gray-500 uppercase tracking-wider">ROI</p>
                  <p className={`text-xl font-bold ${inv.roi_percent > 0 ? "text-green-600" : "text-gray-900"}`}>{inv.roi_percent}%</p>
                </div>
                {role === "admin" && (
                  <button onClick={() => openEdit(inv)} className="btn btn-secondary py-1 px-3 text-xs">Update Asset</button>
                )}
              </div>
            </div>
          </div>
        ))}
        {investments.length === 0 && (
          <div className="col-span-full py-16 text-center bg-gray-50 rounded-xl border border-dashed border-gray-300">
             <p className="text-gray-500 text-sm font-medium">No investments recorded yet.</p>
          </div>
        )}
      </div>

      {editTarget && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="card max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Update: {editTarget.title}</h3>
            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="form-label">Current Market Value (KES)</label>
                <input type="number" step="0.01" required className="input-field" value={editForm.current_value_minor} onChange={e => setEditForm({...editForm, current_value_minor: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Total Income Generated (KES)</label>
                <input type="number" step="0.01" required className="input-field" value={editForm.total_income_minor} onChange={e => setEditForm({...editForm, total_income_minor: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Total Expenses / Maintenance (KES)</label>
                <input type="number" step="0.01" required className="input-field" value={editForm.total_expenses_minor} onChange={e => setEditForm({...editForm, total_expenses_minor: e.target.value})} />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setEditTarget(null)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Save Updates</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}