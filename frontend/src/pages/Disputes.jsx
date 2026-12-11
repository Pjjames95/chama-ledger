import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { useToast } from "../ToastContext";

export default function Disputes() {
  const [disputes, setDisputes] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Form State (Members)
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ subject: "", description: "" });

  // Resolve State (Admins)
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolveData, setResolveData] = useState({ status: "under_review", admin_response: "" });

  const { showToast } = useToast();

  const load = () => {
    api.get("/disputes/").then(r => {
      setDisputes(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    api.get("/group/").then(r => setRole(r.data.my_role));
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/disputes/", form);
      showToast("Dispute submitted successfully.", "success");
      setShowForm(false);
      setForm({ subject: "", description: "" });
      load();
    } catch (err) {
      showToast("Failed to submit dispute.", "error");
    }
  };

  const handleResolve = async () => {
    try {
      await api.patch(`/disputes/${resolveTarget.id}/resolve/`, resolveData);
      showToast("Dispute updated.", "success");
      setResolveTarget(null);
      load();
    } catch (err) {
      showToast("Failed to update dispute.", "error");
    }
  };

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Disputes & Complaints</h1>
          <p className="text-gray-500 mt-1">Raise issues about payments, penalties, or group decisions.</p>
        </div>
        {role === "member" && (
          <button onClick={() => setShowForm(true)} className="btn btn-primary">+ File a Dispute</button>
        )}
      </div>

      {loading ? (
        <p>Loading...</p>
      ) : (
        <div className="space-y-4">
          {disputes.map(d => (
            <div key={d.id} className="card">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="text-lg font-bold">{d.subject}</h3>
                  <p className="text-xs text-gray-500 mt-1">
                    Filed by {d.member_name} ({d.member_email}) on {new Date(d.created_at).toLocaleDateString()}
                  </p>
                </div>
                <StatusBadge status={d.status.replace("_", " ")} />
              </div>
              
              <p className="text-sm text-gray-700 whitespace-pre-wrap mb-4">{d.description}</p>

              {d.admin_response && (
                <div className="bg-brand-50 rounded-lg p-4 mb-4 border border-brand-100">
                  <p className="text-xs font-bold text-brand-900 uppercase mb-1">Admin Response</p>
                  <p className="text-sm text-brand-800 whitespace-pre-wrap">{d.admin_response}</p>
                </div>
              )}

              {role === "admin" && d.status !== "resolved" && d.status !== "closed" && (
                <div className="flex justify-end">
                  <button 
                    onClick={() => { setResolveTarget(d); setResolveData({ status: "resolved", admin_response: "" }); }} 
                    className="btn btn-secondary py-1 text-xs"
                  >
                    Respond / Resolve
                  </button>
                </div>
              )}
            </div>
          ))}
          {disputes.length === 0 && (
            <div className="text-center py-12 card bg-gray-50 border-dashed">
              <p className="text-gray-500">No disputes have been filed.</p>
            </div>
          )}
        </div>
      )}

      {/* File Dispute Modal (Member) */}
      {showForm && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="card max-w-lg w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">File a New Dispute</h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="form-label">Subject</label>
                <input required className="input-field" placeholder="e.g., Missing Contribution" value={form.subject} onChange={e => setForm({...form, subject: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Description</label>
                <textarea required rows="4" className="input-field" placeholder="Explain the issue in detail..." value={form.description} onChange={e => setForm({...form, description: e.target.value})}></textarea>
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Dispute</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Dispute Modal (Admin) */}
      {resolveTarget && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="card max-w-lg w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Resolve Dispute</h3>
            <p className="text-sm text-gray-500 mb-4">Member: {resolveTarget.member_name}</p>
            <div className="space-y-4">
              <div>
                <label className="form-label">Update Status</label>
                <select className="input-field" value={resolveData.status} onChange={e => setResolveData({...resolveData, status: e.target.value})}>
                  <option value="under_review">Under Review</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="form-label">Admin Response</label>
                <textarea required rows="4" className="input-field" value={resolveData.admin_response} onChange={e => setResolveData({...resolveData, admin_response: e.target.value})}></textarea>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button onClick={() => setResolveTarget(null)} className="btn btn-secondary">Cancel</button>
              <button onClick={handleResolve} className="btn btn-primary">Save Resolution</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}