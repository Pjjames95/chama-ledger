import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

export default function Journal() {
  const [entries, setEntries] = useState([]);
  const [totals, setTotals] = useState(null);
  const [filter, setFilter] = useState({ type: "", member: "" });

  const load = () => {
    const params = new URLSearchParams();
    if (filter.type) params.append("type", filter.type);
    if (filter.member) params.append("member", filter.member);
    api.get(`/journal/?${params.toString()}`).then((res) => setEntries(res.data));
    api.get("/group/totals/").then((res) => setTotals(res.data));
  };

  useEffect(load, []);

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <Layout>
      <h1 className="text-2xl font-bold mb-6">Journal Ledger</h1>

      {totals && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="card"><p className="text-sm text-gray-500">Cash on Hand</p><p className="text-xl font-bold">{ksh(totals.cash_on_hand_minor)}</p></div>
          <div className="card"><p className="text-sm text-gray-500">Outstanding Loans</p><p className="text-xl font-bold">{ksh(totals.outstanding_loans_minor)}</p></div>
          <div className="card"><p className="text-sm text-gray-500">Penalties Collected</p><p className="text-xl font-bold">{ksh(totals.penalties_collected_minor)}</p></div>
        </div>
      )}

      <div className="flex space-x-4 mb-4">
        <input placeholder="Filter by member email" value={filter.member} onChange={(e) => setFilter({ ...filter, member: e.target.value })} className="input-field w-64" />
        <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })} className="input-field w-48">
          <option value="">All Types</option>
          <option value="share">Share</option>
          <option value="welfare">Welfare</option>
          <option value="fine">Fine</option>
          <option value="mchezo">Mchezo</option>
          <option value="loan_disbursement">Loan Disbursement</option>
          <option value="loan_repayment">Loan Repayment</option>
          <option value="penalty">Penalty</option>
          <option value="reversal">Reversal</option>
        </select>
        <button onClick={load} className="btn-secondary">Apply</button>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="min-w-full divide-y divide-gray-300">
          <thead className="bg-gray-50">
            <tr>
              <th className="table-th">Date</th>
              <th className="table-th">Type</th>
              <th className="table-th">Member</th>
              <th className="table-th text-right">Amount</th>
              <th className="table-th">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="table-td">{new Date(e.created_at).toLocaleString()}</td>
                <td className="table-td capitalize">{e.entry_type.replace('_', ' ')}</td>
                <td className="table-td">{e.member_email || "-"}</td>
                <td className={`table-td text-right font-medium ${e.amount_minor < 0 ? "text-red-600" : "text-green-600"}`}>{e.amount_display}</td>
                <td className="table-td capitalize">{e.status}</td>
              </tr>
            ))}
            {entries.length === 0 && <tr><td colSpan="5" className="table-td text-center">No entries found.</td></tr>}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}