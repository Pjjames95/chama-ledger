import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { formatKES } from "../utils";
import { useToast } from "../ToastContext";

const ENTRY_TYPES = [
  { value: "share", label: "Share Contribution" },
  { value: "welfare", label: "Welfare Contribution" },
  { value: "loan_repayment", label: "Loan Repayment" },
];

export default function Reconciliation() {
  const [unmatched, setUnmatched] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Modal State
  const [matchTarget, setMatchTarget] = useState(null);
  const [matchData, setMatchData] = useState({ member_email: "", entry_type: "share" });
  const { showToast } = useToast();

  const fetchData = () => {
    setLoading(true);
    Promise.all([
      api.get("/reconciliation/unmatched/"),
      api.get("/group/members/")
    ]).then(([unmatchedRes, membersRes]) => {
      setUnmatched(unmatchedRes.data);
      setMembers(membersRes.data);
    }).catch(() => {
      showToast("Failed to load reconciliation data.", "error");
    }).finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleMatch = async () => {
    try {
      await api.post("/reconciliation/match/", {
        transaction_id: matchTarget.id,
        member_email: matchData.member_email,
        entry_type: matchData.entry_type,
      });
      showToast("Payment matched successfully.", "success");
      setMatchTarget(null);
      fetchData(); // Refresh list
    } catch (err) {
      showToast("Failed to match payment.", "error");
    }
  };

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Financial Reconciliation</h1>
        <p className="text-gray-500 mt-1">Match M-Pesa payments to member accounts.</p>
      </div>

      <div className="card mb-6 bg-blue-50 border-blue-100">
        <h2 className="text-sm font-bold text-blue-900 mb-1">What is this page?</h2>
        <p className="text-sm text-blue-800">
          If a member pays via M-Pesa but their payment doesn't automatically link to their account (e.g., wrong account number), it will show up here. You can manually assign it to the correct member.
        </p>
      </div>

      {loading ? (
        <p className="text-gray-500 p-4">Loading unmatched payments...</p>
      ) : (
        <div className="table-wrapper">
          <table className="table-base">
            <thead>
              <tr>
                <th className="table-th">Date</th>
                <th className="table-th">Receipt No.</th>
                <th className="table-th">Phone Number</th>
                <th className="table-th text-right">Amount</th>
                <th className="table-th text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {unmatched.map((tx) => (
                <tr key={tx.id} className="hover:bg-gray-50/50">
                  <td className="table-td">{new Date(tx.date).toLocaleString()}</td>
                  <td className="table-td font-mono text-sm">{tx.receipt}</td>
                  <td className="table-td">{tx.phone}</td>
                  <td className="table-td text-right font-semibold money-text text-brand-600">{formatKES(tx.amount)}</td>
                  <td className="table-td text-right">
                    <button 
                      onClick={() => { setMatchTarget(tx); setMatchData({ member_email: "", entry_type: "share" }); }}
                      className="btn btn-primary py-1 text-xs"
                    >
                      Match Payment
                    </button>
                  </td>
                </tr>
              ))}
              {unmatched.length === 0 && (
                <tr>
                  <td colSpan="5" className="table-td text-center py-8 text-gray-500">
                    🎉 Excellent! All M-Pesa payments are fully matched.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Match Modal */}
      {matchTarget && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="card max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-1">Match Payment</h3>
            <p className="text-sm text-gray-500 mb-4">
              Receipt: <span className="font-mono">{matchTarget.receipt}</span> for <strong>{formatKES(matchTarget.amount)}</strong>
            </p>

            <div className="space-y-4">
              <div>
                <label className="form-label">Assign to Member</label>
                <select className="input-field" value={matchData.member_email} onChange={e => setMatchData({...matchData, member_email: e.target.value})}>
                  <option value="">— Select member —</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.user_email}>{m.user_full_name} ({m.user_email})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Contribution Type</label>
                <select className="input-field" value={matchData.entry_type} onChange={e => setMatchData({...matchData, entry_type: e.target.value})}>
                  {ENTRY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-8">
              <button onClick={() => setMatchTarget(null)} className="btn btn-secondary">Cancel</button>
              <button onClick={handleMatch} disabled={!matchData.member_email} className="btn btn-primary">Confirm Match</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}