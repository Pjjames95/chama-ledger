import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { formatKES } from "../utils";
import { useToast } from "../ToastContext";

export default function Approvals() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const fetchRequests = () => {
    api.get("/approvals/").then(r => {
      setRequests(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const handleAction = async (id, action) => {
    const note = prompt(`Enter a note for this ${action} (optional):`);
    if (note === null) return; // user cancelled

    try {
      await api.post(`/approvals/${id}/action/`, { action, note });
      showToast(`Request ${action}d successfully.`, "success");
      fetchRequests();
    } catch (err) {
      showToast(err.response?.data?.detail || "Failed to process request.", "error");
    }
  };

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Pending Approvals</h1>
        <p className="text-gray-500 mt-1">Review high-value transactions requiring a second signature.</p>
      </div>

      {loading ? (
        <p>Loading...</p>
      ) : (
        <div className="space-y-4">
          {requests.map(req => (
            <div key={req.id} className="card border-l-4 border-yellow-500">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h3 className="text-lg font-bold text-gray-900 capitalize">{req.request_type} Request</h3>
                  <p className="text-sm text-gray-500">Requested by {req.requested_by_email}</p>
                </div>
                <span className="text-xl font-bold text-brand-600 money-text">{formatKES(req.amount_minor)}</span>
              </div>
              
              <p className="text-sm text-gray-700 mb-4">{req.description}</p>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button onClick={() => handleAction(req.id, "reject")} className="btn btn-danger py-1.5 px-4 text-xs">Reject</button>
                <button onClick={() => handleAction(req.id, "approve")} className="btn btn-primary py-1.5 px-4 text-xs bg-green-600 hover:bg-green-500">Approve</button>
              </div>
            </div>
          ))}
          {requests.length === 0 && (
            <div className="text-center py-12 card bg-gray-50 border-dashed">
              <p className="text-gray-500">No pending approvals. All clear!</p>
            </div>
          )}
        </div>
      )}
    </Layout>
  );
}