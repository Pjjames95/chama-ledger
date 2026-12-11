import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { useToast } from "../ToastContext";

export default function AuditLog() {
  const [flags, setFlags] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const fetchFlags = () => {
    api.get("/flags/").then(r => {
      setFlags(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    fetchFlags();
  }, []);

  const handleResolve = async (id, action) => {
    try {
      await api.post(`/flags/${id}/resolve/`, { action });
      showToast(`Flag marked as ${action}.`, "success");
      fetchFlags();
    } catch (err) {
      showToast("Failed to update flag.", "error");
    }
  };

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Audit & Anomaly Detection</h1>
        <p className="text-gray-500 mt-1">Review system-flagged transactions for potential fraud.</p>
      </div>

      {loading ? (
        <p>Loading audit flags...</p>
      ) : (
        <div className="space-y-4">
          {flags.map(flag => (
            <div key={flag.id} className="card border-l-4 border-red-500 bg-red-50/30">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h3 className="text-lg font-bold text-red-800">{flag.flag_type_display}</h3>
                  <p className="text-sm text-gray-600">Member: {flag.related_member_email || "System"}</p>
                </div>
                <span className="text-xs text-gray-500">{new Date(flag.created_at).toLocaleString()}</span>
              </div>
              <p className="text-sm text-gray-700 mb-4">{flag.description}</p>
              
              <div className="flex justify-end gap-3 pt-4 border-t border-red-200">
                <button onClick={() => handleResolve(flag.id, "dismissed")} className="btn btn-secondary py-1 px-4 text-xs">Dismiss (False Alarm)</button>
                <button onClick={() => handleResolve(flag.id, "reviewed")} className="btn btn-primary py-1 px-4 text-xs bg-red-600 hover:bg-red-500">Mark as Reviewed</button>
              </div>
            </div>
          ))}
          {flags.length === 0 && (
            <div className="text-center py-12 card bg-gray-50 border-dashed">
              <span className="text-4xl block mb-2">🛡️</span>
              <p className="text-gray-500">No suspicious activity detected. The ledger is clean.</p>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}