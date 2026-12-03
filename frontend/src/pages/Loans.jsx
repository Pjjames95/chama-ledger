import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { formatKES, toMinorUnits } from "../utils";

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [role, setRole] = useState(null);
  const [form, setForm] = useState({ principal_minor: "", purpose: "", term_periods: 3 });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();

  const load = () => api.get("/loans/").then((r) => setLoans(r.data));

  useEffect(() => {
    api.get("/group/").then((r) => setRole(r.data.my_role));
    load();
  }, []);

  const request = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/loans/", { ...form, principal_minor: toMinorUnits(form.principal_minor) });
      setForm({ principal_minor: "", purpose: "", term_periods: 3 });
      setToast({ message: "Loan requested successfully.", type: "success" });
      load();
    } catch (err) {
      setToast({ message: JSON.stringify(err.response?.data || err.message), type: "error" });
    } finally {
      setLoading(false);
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

  const repay = async (loanId) => {
    const el = document.getElementById(`repay-${loanId}`);
    const amount = toMinorUnits(el.value);
    if (!amount || amount <= 0) return setToast({ message: "Enter a valid amount.", type: "error" });
    
    try {
      await api.post(`/loans/${loanId}/repay/`, { amount_minor: amount });
      el.value = "";
      setToast({ message: "Repayment recorded.", type: "success" });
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
        
        {role === "member" && (
          <form onSubmit={request} className="flex flex-wrap gap-3 items-end bg-white p-3 rounded-xl ring-1 ring-gray-900/5 shadow-sm w-full md:w-auto">
            <div>
              <label className="form-label text-xs">Amount (KES)</label>
              <input type="number" step="0.01" className="input-field py-1.5 w-32" value={form.principal_minor} onChange={(e) => setForm({...form, principal_minor: e.target.value})} required />
            </div>
            <div>
              <label className="form-label text-xs">Term</label>
              <input type="number" className="input-field py-1.5 w-20" value={form.term_periods} onChange={(e) => setForm({...form, term_periods: e.target.value})} required />
            </div>
            <button type="submit" disabled={loading} className="btn-primary py-1.5">Request</button>
          </form>
        )}
      </div>

      <div className="space-y-6">
        {loans.map((l) => {
          const totalPayable = l.installments.reduce((sum, i) => sum + i.principal_due_minor + i.interest_due_minor, 0);
          const totalPaid = l.installments.reduce((sum, i) => sum + i.principal_paid_minor + i.interest_paid_minor, 0);
          const balance = totalPayable - totalPaid;
          const progressPercent = totalPayable === 0 ? 0 : Math.round((totalPaid / totalPayable) * 100);

          return (
            <div key={l.id} className="card p-0 overflow-hidden">
              {/* Header Area */}
              <div className="p-6 border-b border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gray-50/50">
                <div>
                  <h3 className="text-lg font-bold">Loan #{l.id}</h3>
                  <p className="text-sm text-gray-500 mt-1">{l.member_full_name || l.member_email} · {l.term_periods} periods · {l.interest_rate}% {l.interest_type}</p>
                </div>
                <StatusBadge status={l.status} />
              </div>

              {/* Financial Summary */}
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
                  
                  {/* Progress Bar */}
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-gray-700">Repayment Progress</span>
                      <span className="font-bold text-brand-600">{progressPercent}%</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-3">
                      <div 
                        className={`h-3 rounded-full transition-all duration-500 ${progressPercent === 100 ? 'bg-green-500' : 'bg-brand-500'}`} 
                        style={{ width: `${progressPercent}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Admin Actions */}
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
                  {(l.status === 'disbursed' || l.status === 'repaying') && (
                    <div className="flex items-center gap-2 w-full md:w-auto">
                      <input type="number" step="0.01" placeholder="Repay amount (KES)" className="input-field py-2 w-full md:w-48" id={`repay-${l.id}`} />
                      <button onClick={() => repay(l.id)} className="btn-secondary py-2 whitespace-nowrap">Record Repayment</button>
                    </div>
                  )}
                </div>
              )}

              {/* Member Pay Button */}
              {role === "member" && (l.status === "disbursed" || l.status === "repaying") && (
                <div className="px-6 py-4 bg-brand-50 border-t border-brand-100 flex flex-col md:flex-row justify-between items-center gap-4">
                  <div>
                    <p className="text-sm font-medium text-brand-900">Make a payment</p>
                    <p className="text-xs text-brand-700">Pay directly from your phone via M-Pesa.</p>
                  </div>
                  <button onClick={() => navigate("/pay")} className="btn-primary w-full md:w-auto shadow-md">Pay via M-Pesa</button>
                </div>
              )}

              {/* Schedule Table */}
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
                          <th className="table-th text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {l.installments.map((i) => {
                          const isPaid = i.principal_paid_minor >= i.principal_due_minor && i.interest_paid_minor >= i.interest_due_minor;
                          return (
                            <tr key={i.id} className={isPaid ? "bg-gray-50/50" : ""}>
                              <td className="table-td">{i.sequence}</td>
                              <td className="table-td">{i.due_date}</td>
                              <td className="table-td text-right money-text">{formatKES(i.principal_due_minor)}</td>
                              <td className="table-td text-right money-text">{formatKES(i.interest_due_minor)}</td>
                              <td className="table-td text-right">
                                <StatusBadge status={isPaid ? "paid" : "pending"} />
                              </td>
                            </tr>
                          );
                        })}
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