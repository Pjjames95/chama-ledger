import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import Toast from "../components/Toast";
import { formatKES, toMinorUnits } from "../utils";

export default function Investments() {
  const [investments, setInvestments] = useState([]);
  const [role, setRole] = useState(null);
  const [showForm, setShowForm] = useState(false);
  
  // Form State
  const [form, setForm] = useState({ title: "", description: "", amount_kes: "", current_value_kes: "", image: null });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const fetchInvestments = () => {
    api.get("/investments/").then(r => setInvestments(r.data)).catch(() => {});
  };

  useEffect(() => {
    api.get("/group/").then(r => setRole(r.data.my_role)).catch(() => {});
    fetchInvestments();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("title", form.title);
      formData.append("description", form.description);
      formData.append("amount_invested_minor", toMinorUnits(form.amount_kes));
      // If the backend supports current value, send it
      if (form.current_value_kes) formData.append("current_value_minor", toMinorUnits(form.current_value_kes));
      if (form.image) formData.append("image", form.image);

      await api.post("/investments/", formData, { headers: { "Content-Type": "multipart/form-data" } });
      
      setToast({ message: "Investment recorded successfully.", type: "success" });
      setShowForm(false);
      setForm({ title: "", description: "", amount_kes: "", current_value_kes: "", image: null });
      fetchInvestments();
    } catch (err) {
      setToast({ message: "Failed to save investment.", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Group Investments</h1>
          <p className="text-gray-500 mt-1">Assets and properties owned by the chama.</p>
        </div>
        {role === "admin" && (
          <button onClick={() => setShowForm(true)} className="btn-primary">+ Record Asset</button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {investments.map(inv => (
          <div key={inv.id} className="card p-0 overflow-hidden flex flex-col group hover:shadow-md transition-all">
            {/* Image Area with Fallback */}
            <div className="h-48 w-full bg-gray-100 relative overflow-hidden">
              <img 
                src={inv.image ? `http://127.0.0.1:8000${inv.image}` : "https://placehold.co/600x400/f3f4f6/9ca3af?text=No+Image"} 
                alt={inv.title} 
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                onError={(e) => { e.target.src = "https://placehold.co/600x400/f3f4f6/9ca3af?text=Image+Unavailable"; }}
              />
              <div className="absolute top-3 right-3">
                <span className="bg-white/90 backdrop-blur text-gray-800 text-xs font-bold px-2 py-1 rounded shadow-sm">Asset</span>
              </div>
            </div>

            {/* Content Area */}
            <div className="p-6 flex flex-col flex-1">
              <h3 className="text-lg font-bold text-gray-900 mb-1">{inv.title}</h3>
              <p className="text-sm text-gray-500 flex-1 mb-4 line-clamp-2">{inv.description || "No description provided."}</p>
              
              <div className="pt-4 border-t border-gray-100">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Total Invested</span>
                  <span className="text-base font-bold text-gray-900 money-text">{formatKES(inv.amount_invested_minor)}</span>
                </div>
                {/* Optional Current Value Display */}
                {inv.current_value_minor && (
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Current Value</span>
                    <span className="text-base font-bold text-brand-600 money-text">{formatKES(inv.current_value_minor)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
        {investments.length === 0 && (
          <div className="col-span-full py-16 text-center bg-gray-50 rounded-xl border border-dashed border-gray-300">
             <span className="text-4xl mb-3 block">🏗️</span>
             <p className="text-gray-500 text-sm font-medium">No investments recorded yet.</p>
             {role === "admin" && <p className="text-gray-400 text-xs mt-1">Click "Record Asset" to add the group's first investment.</p>}
          </div>
        )}
      </div>

      {/* Admin Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="card max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Record New Asset</h3>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="form-label">Title (e.g., Purchase of Water Tank)</label>
                <input required className="input-field" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Amount Invested (KES)</label>
                  <input type="number" step="0.01" required className="input-field" value={form.amount_kes} onChange={e => setForm({...form, amount_kes: e.target.value})} />
                </div>
                <div>
                  <label className="form-label">Current Value (Optional)</label>
                  <input type="number" step="0.01" className="input-field" value={form.current_value_kes} onChange={e => setForm({...form, current_value_kes: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="form-label">Description (Optional)</label>
                <textarea rows="2" className="input-field" value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Image (Optional)</label>
                <input type="file" accept="image/*" onChange={e => setForm({...form, image: e.target.files[0]})} className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100" />
              </div>
              
              <div className="flex justify-end space-x-3 mt-8">
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={loading} className="btn-primary">{loading ? "Saving..." : "Save Asset"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}