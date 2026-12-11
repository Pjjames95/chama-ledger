import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { formatKES } from "../utils";

export default function Journal() {
  const [entries, setEntries] = useState([]);
  const [totals, setTotals] = useState(null);
  const [filter, setFilter] = useState({ type: "", member: "", from: "", to: "" });

  const load = () => {
    const params = new URLSearchParams();
    if (filter.type) params.append("type", filter.type);
    if (filter.member) params.append("member", filter.member);
    if (filter.from) params.append("from", filter.from);
    if (filter.to) params.append("to", filter.to);
    
    api.get(`/journal/?${params.toString()}`).then((res) => setEntries(res.data));
    api.get("/group/totals/").then((res) => setTotals(res.data));
  };

  useEffect(() => {
    load();
  }, []);

  const clearFilters = () => {
    setFilter({ type: "", member: "", from: "", to: "" });
    api.get("/journal/").then((res) => setEntries(res.data));
  };

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Journal Ledger</h1>
        <p className="text-gray-500 mt-1">Comprehensive list of all financial movements.</p>
      </div>

      {totals && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="card bg-gradient-to-br from-brand-600 to-brand-900 text-white ring-0">
            <p className="text-brand-100 text-sm font-medium">Cash on Hand</p>
            <p className="text-2xl font-bold mt-1 money-text">{formatKES(totals.cash_on_hand_minor)}</p>
          </div>
          <div className="card">
            <p className="text-gray-500 text-sm font-medium">Outstanding Loans</p>
            <p className="text-2xl font-bold mt-1 text-gray-900 money-text">{formatKES(totals.outstanding_loans_minor)}</p>
          </div>
          <div className="card">
            <p className="text-gray-500 text-sm font-medium">Penalties Collected</p>
            <p className="text-2xl font-bold mt-1 text-red-600 money-text">{formatKES(totals.penalties_collected_minor)}</p>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end mb-4 gap-4 bg-white p-4 rounded-xl ring-1 ring-gray-900/5 shadow-sm">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 w-full lg:w-auto">
          <div className="col-span-2 md:col-span-1">
            <label className="form-label">Member Email</label>
            <input placeholder="Search email..." value={filter.member} onChange={(e) => setFilter({ ...filter, member: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="form-label">From Date</label>
            <input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="form-label">To Date</label>
            <input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="form-label">Type</label>
            <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })} className="input-field">
              <option value="">All Types</option>
              <option value="share">Share</option>
              <option value="welfare">Welfare</option>
              <option value="fine">Fine</option>
              <option value="loan_disbursement">Loan Disbursement</option>
              <option value="loan_repayment">Loan Repayment</option>
              <option value="penalty">Penalty</option>
            </select>
          </div>
        </div>
        <div className="flex gap-2 w-full lg:w-auto">
          <button onClick={clearFilters} className="btn btn-secondary flex-1 lg:flex-none">Clear</button>
          <button onClick={load} className="btn btn-primary flex-1 lg:flex-none">Apply Filters</button>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="table-base">
          <thead>
            <tr>
              <th className="table-th">Date</th>
              <th className="table-th">Type</th>
              <th className="table-th">Member / Details</th>
              <th className="table-th text-right">Amount</th>
              <th className="table-th">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {entries.map((e) => (
              <tr key={e.id} className="hover:bg-gray-50/50 transition-colors">
                <td className="table-td whitespace-nowrap text-sm">{new Date(e.created_at).toLocaleString()}</td>
                <td className="table-td capitalize font-medium">{e.entry_type.replace('_', ' ')}</td>
                <td className="table-td text-sm">
                  <div className="font-medium text-gray-900">{e.member_email || "System"}</div>
                  {e.reference && <div className="text-xs text-gray-500 mt-0.5">{e.reference}</div>}
                </td>
                <td className={`table-td text-right font-semibold money-text ${e.amount_minor < 0 ? "text-red-600" : "text-gray-900"}`}>{e.amount_display}</td>
                <td className="table-td"><StatusBadge status={e.status} /></td>
              </tr>
            ))}
            {entries.length === 0 && <tr><td colSpan="5" className="table-td text-center py-8 text-gray-500">No journal entries found.</td></tr>}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}