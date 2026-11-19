import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [role, setRole] = useState(null);
  const [form, setForm] = useState({ principal_minor: "", purpose: "", term_periods: 3 });
  
  const load = () => api.get("/loans/").then((r) => setLoans(r.data));

  useEffect(() => {
    api.get("/group/").then((r) => setRole(r.data.my_role));
    load();
  }, []);

  const request = async (e) => {
    e.preventDefault();
    try {
      await api.post("/loans/", { ...form, principal_minor: Number(form.principal_minor) });
      setForm({ principal_minor: "", purpose: "", term_periods: 3 });
      load();
    } catch (err) {
      alert(JSON.stringify(err.response?.data || err.message));
    }
  };

  const act = async (id, action) => {
    try {
      await api.post(`/loans/${id}/${action}/`, {});
      load();
    } catch (err) {
      alert(JSON.stringify(err.response?.data || err.message));
    }
  };

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Loans</h1>
        {role === "member" && (
          <form onSubmit={request} className="flex space-x-2">
            <input type="number" placeholder="Amount (Minor)" className="input-field w-32" value={form.principal_minor} onChange={(e) => setForm({...form, principal_minor: e.target.value})} required />
            <input type="number" placeholder="Term" className="input-field w-20" value={form.term_periods} onChange={(e) => setForm({...form, term_periods: e.target.value})} required />
            <button type="submit" className="btn-primary">Request</button>
          </form>
        )}
      </div>

      <div className="space-y-6">
        {loans.map((l) => (
          <div key={l.id} className="card">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold">Loan #{l.id} — {ksh(l.principal_minor)}</h3>
                <p className="text-sm text-gray-500">{l.member_email} · {l.term_periods} periods · {l.interest_rate}% {l.interest_type}</p>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-medium uppercase tracking-wider ${
                l.status === 'requested' ? 'bg-yellow-100 text-yellow-800' :
                l.status === 'approved' ? 'bg-blue-100 text-blue-800' :
                l.status === 'disbursed' || l.status === 'repaying' ? 'bg-purple-100 text-purple-800' :
                l.status === 'closed' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
              }`}>
                {l.status}
              </span>
            </div>

            {role === "admin" && (
              <div className="mt-4 flex space-x-2 border-t pt-4">
                {l.status === 'requested' && (
                  <>
                    <button onClick={() => act(l.id, "approve")} className="btn-primary py-1 text-xs">Approve</button>
                    <button onClick={() => act(l.id, "reject")} className="btn-danger py-1 text-xs">Reject</button>
                  </>
                )}
                {l.status === 'approved' && (
                  <button onClick={() => act(l.id, "disburse")} className="btn-primary py-1 text-xs">Disburse</button>
                )}
                {(l.status === 'disbursed' || l.status === 'repaying') && (
                  <div className="flex items-center space-x-2">
                    <input type="number" placeholder="Repay amount" className="input-field w-32 py-1" id={`repay-${l.id}`} />
                    <button onClick={async () => {
                      const val = Number(document.getElementById(`repay-${l.id}`).value);
                      if (val > 0) { await api.post(`/loans/${l.id}/repay/`, { amount_minor: val }); load(); }
                    }} className="btn-secondary py-1 text-xs">Repay</button>
                  </div>
                )}
              </div>
            )}

            {l.installments.length > 0 && (
              <div className="mt-6 overflow-hidden shadow ring-1 ring-black ring-opacity-5 rounded-lg">
                <table className="min-w-full divide-y divide-gray-300">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="table-th">#</th>
                      <th className="table-th">Due Date</th>
                      <th className="table-th">Principal</th>
                      <th className="table-th">Interest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 bg-white">
                    {l.installments.map((i) => (
                      <tr key={i.id}>
                        <td className="table-td">{i.sequence}</td>
                        <td className="table-td">{i.due_date}</td>
                        <td className="table-td">{i.principal_due_display}</td>
                        <td className="table-td">{i.interest_due_display}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    </Layout>
  );
}