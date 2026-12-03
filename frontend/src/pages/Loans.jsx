import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { formatKES, toMinorUnits } from "../utils";
import { useAuth } from "../AuthContext";

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [role, setRole] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [members, setMembers] = useState([]);
  const [guarantees, setGuarantees] = useState([]);
  
  const [form, setForm] = useState({ principal_minor: "", purpose: "", term_periods: 3 });
  const [selectedGuarantors, setSelectedGuarantors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const { user } = useAuth();
  const navigate = useNavigate();

  const load = () => {
    api.get("/loans/").then((r) => setLoans(r.data));
    api.get("/loans/guarantees/").then((r) => setGuarantees(r.data)).catch(() => {});
  };

  useEffect(() => {
    api.get("/group/").then((r) => setRole(r.data.my_role));
    api.get("/group/members/").then((r) => setMembers(r.data));
    api.get("/loans/eligibility/").then((r) => setEligibility(r.data)).catch(() => {});
    load();
  }, []);

  const request = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/loans/", { 
        ...form, 
        principal_minor: toMinorUnits(form.principal_minor),
        guarantor_emails: selectedGuarantors
      });
      setForm({ principal_minor: "", purpose: "", term_periods: 3 });
      setSelectedGuarantors([]);
      setToast({ message: "Loan requested successfully.", type: "success" });
      load();
    } catch (err) {
      setToast({ message: JSON.stringify(err.response?.data || err.message), type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const handleGuaranteeAction = async (id, action) => {
    try {
      await api.post("/loans/guarantees/", { guarantee_id: id, action });
      setToast({ message: `Guarantee ${action}ed.`, type: "success" });
      load();
    } catch (err) {
      setToast({ message: "Failed to update guarantee.", type: "error" });
    }
  };

  const act = async (id, action) => {
    try {
      await api.post(`/loans/${id}/${action}/`, {});
      setToast({ message: `Loan ${action}ed successfully.`, type: "success" });
      load();
    } catch (err) {
      setToast({ message: JSON.stringify(err.response?.data || err.message), type: "error" });
    }
  };

  return (
    <Layout>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Loans</h1>
          <p className="text-gray-500 mt-1">Manage group micro-lending and repayments.</p>
        </div>
      </div>

      {/* Guarantee Requests Widget */}
      {role === "member" && guarantees.length > 0 && (
        <div className="card mb-8 border-l-4 border-yellow-500 bg-yellow-50">
          <h2 className="text-lg font-bold text-yellow-900 mb-3">Guarantee Requests</h2>
          <div className="space-y-3">
            {guarantees.map(g => (
              <div key={g.id} className="bg-white p-4 rounded-lg shadow-sm border border-gray-100 flex justify-between items-center">
                <div>
                  <p className="text-sm font-bold text-gray-900">{g.borrower_name} is requesting a loan</p>
                  <p className="text-xs text-gray-500">Amount: {formatKES(g.loan_amount)} · You are guaranteeing: <strong className="text-red-600">{formatKES(g.amount_guaranteed)}</strong></p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleGuaranteeAction(g.id, "approve")} className="btn-primary py-1 px-3 text-xs">Approve</button>
                  <button onClick={() => handleGuaranteeAction(g.id, "reject")} className="btn-danger py-1 px-3 text-xs">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Loan Request Form */}
      {role === "member" && (
        <div className="card mb-8 bg-brand-50 border-brand-100">
          <h2 className="text-lg font-bold text-brand-900 mb-2">Request a Loan</h2>
          {eligibility && (
            <p className="text-sm text-brand-700 mb-4">
              Your Savings: <strong>{formatKES(eligibility.savings_minor)}</strong> · 
              Max Loan: <strong>{formatKES(eligibility.max_borrowable_minor)}</strong>
            </p>
          )}
          
          <form onSubmit={request} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="form-label">Amount (KES)</label>
                <input type="number" step="0.01" placeholder="0.00" className="input-field" value={form.principal_minor} onChange={(e) => setForm({...form, principal_minor: e.target.value})} required />
              </div>
              <div>
                <label className="form-label">Term (Periods)</label>
                <input type="number" className="input-field" value={form.term_periods} onChange={(e) => setForm({...form, term_periods: e.target.value})} required />
              </div>
              <div>
                <label className="form-label">Purpose (Optional)</label>
                <input placeholder="e.g. Business stock" className="input-field" value={form.purpose} onChange={(e) => setForm({...form, purpose: e.target.value})} />
              </div>
            </div>

            <div>
              <label className="form-label">Select Guarantors (Min 1)</label>
              <select 
                multiple 
                className="input-field h-24"
                onChange={(e) => {
                  const options = [...e.target.selectedOptions];
                  setSelectedGuarantors(options.map(o => o.value));
                }}
              >
                {members.filter(m => m.user_email !== user.email).map(m => (
                  <option key={m.id} value={m.user_email}>{m.user_full_name} ({m.user_email})</option>
                ))}
              </select>
              <p className="text-xs text-gray-500 mt-1">Hold Ctrl / Cmd to select multiple members.</p>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={loading} className="btn-primary">Submit Request</button>
            </div>
          </form>
        </div>
      )}

      {/* Existing Loan List */}
      <div className="space-y-6">
        {loans.map((l) => {
          const totalPayable = l.installments.reduce((sum, i) => sum + i.principal_due_minor + i.interest_due_minor, 0);
          const totalPaid = l.installments.reduce((sum, i) => sum + i.principal_paid_minor + i.interest_paid_minor, 0);
          const balance = totalPayable - totalPaid;
          const progressPercent = totalPayable === 0 ? 0 : Math.round((totalPaid / totalPayable) * 100);

          return (
            <div key={l.id} className="card p-0 overflow-hidden">
              <div className="p-6 border-b border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gray-50/50">
                <div>
                  <h3 className="text-lg font-bold">Loan #{l.id}</h3>
                  <p className="text-sm text-gray-500 mt-1">{l.member_full_name} · {l.term_periods} periods · {l.interest_rate}% {l.interest_type}</p>
                </div>
                <StatusBadge status={l.status} />
              </div>

              {l.installments.length > 0 && (
                <div className="p-6">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-6">
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wide">Principal</p>
                      <p className="font-semibold text-gray-900 money-text">{formatKES(l.principal_minor)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wide">Total Payable</p>
                      <p className="font-semibold text-gray-900 money-text">{formatKES(totalPayable)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wide">Amount Paid</p>
                      <p className="font-semibold text-green-600 money-text">{formatKES(totalPaid)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500 uppercase tracking-wide">Remaining</p>
                      <p className="font-semibold text-red-600 money-text">{formatKES(balance)}</p>
                    </div>
                  </div>
                  
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-gray-700">Repayment Progress</span>
                      <span className="font-bold text-brand-600">{progressPercent}%</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div className={`h-3 rounded-full transition-all duration-500 ${progressPercent === 100 ? 'bg-green-500' : 'bg-brand-500'}`} style={{ width: `${progressPercent}%` }}></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Guarantors Display */}
              {l.guarantors && l.guarantors.length > 0 && (
                <div className="px-6 py-4 bg-gray-50 border-t border-gray-100">
                  <p className="text-xs font-bold text-gray-500 uppercase mb-2">Guarantors</p>
                  <div className="flex flex-wrap gap-2">
                    {l.guarantors.map(g => (
                      <span key={g.id} className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border ${g.status === 'approved' ? 'bg-green-50 border-green-200 text-green-700' : g.status === 'rejected' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-yellow-50 border-yellow-200 text-yellow-700'}`}>
                        {g.member_name} · {formatKES(g.amount_guaranteed_minor)} · {g.status}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {role === "admin" && (
                <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex flex-col md:flex-row gap-4 items-center justify-between">
                  <div className="flex gap-2 w-full md:w-auto">
                    {l.status === 'requested' && (
                      <>
                        <button onClick={() => act(l.id, "approve")} className="btn-primary py-2 px-6 bg-blue-600 hover:bg-blue-500">Approve</button>
                        <button onClick={() => act(l.id, "reject")} className="btn-danger py-2 px-6">Reject</button>
                      </>
                    )}
                    {l.status === 'approved' && (
                      <button onClick={() => act(l.id, "disburse")} className="btn-primary py-2 px-6 bg-green-600 hover:bg-green-500">Disburse Funds</button>
                    )}
                  </div>
                </div>
              )}

              {role === "member" && (l.status === "disbursed" || l.status === "repaying") && (
                <div className="px-6 py-4 bg-brand-50 border-t border-brand-100 flex flex-col md:flex-row justify-between items-center gap-4">
                  <p className="text-sm font-medium text-brand-900">Pay directly from your phone via M-Pesa.</p>
                  <button onClick={() => navigate("/pay")} className="btn-primary w-full md:w-auto shadow-md">Pay via M-Pesa</button>
                </div>
              )}

              {l.installments.length > 0 && (
                <div className="p-6 border-t border-gray-100 bg-white">
                  <h4 className="text-sm font-bold text-gray-900 mb-3">Repayment Schedule</h4>
                  <div className="table-wrapper">
                    <table className="table-base">
                      <thead>
                        <tr>
                          <th className="table-th">#</th>
                          <th className="table-th">Due Date</th>
                          <th className="table-th text-right">Principal</th>
                          <th className="table-th text-right">Interest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {l.installments.map((i) => (
                          <tr key={i.id}>
                            <td className="table-td">{i.sequence}</td>
                            <td className="table-td">{i.due_date}</td>
                            <td className="table-td text-right money-text">{formatKES(i.principal_due_minor)}</td>
                            <td className="table-td text-right money-text">{formatKES(i.interest_due_minor)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Layout>
  );
}