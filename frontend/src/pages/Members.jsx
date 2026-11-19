import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

export default function Members() {
  const [rows, setRows] = useState([]);

  const load = () => api.get("/members/summary/").then((r) => setRows(r.data));
  useEffect(() => {
    load();
  }, []);

  const downloadGroupStatement = async () => {
    const res = await api.get("/statements/group/", { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement("a");
    a.href = url;
    a.download = "group_statement.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const exitMember = async (email) => {
    const notes = prompt(`Notes for ${email} exit (optional):`);
    if (notes === null) return;
    if (!confirm(`Settle and exit ${email}? This is irreversible.`)) return;
    try {
      const r = await api.post(`/members/${email}/exit/`, { notes });
      alert(`Settled: KES ${(r.data.settled_minor / 100).toFixed(2)}`);
      load();
    } catch (err) {
      alert("Failed: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Members</h1>
        <button onClick={downloadGroupStatement} className="btn-secondary">Download Group Statement (CSV)</button>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="min-w-full divide-y divide-gray-300">
          <thead className="bg-gray-50">
            <tr>
              <th className="table-th">Member</th>
              <th className="table-th">Role</th>
              <th className="table-th text-right">Savings</th>
              <th className="table-th text-right">Active Loans</th>
              <th className="table-th text-right">Pending</th>
              <th className="table-th">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {rows.map((m) => (
              <tr key={m.email}>
                <td className="table-td">
                  <div className="font-medium text-gray-900">{m.full_name}</div>
                  <div className="text-gray-500 text-xs">{m.email}</div>
                </td>
                <td className="table-td capitalize">{m.role}</td>
                <td className="table-td text-right font-medium">{ksh(m.savings_minor)}</td>
                <td className="table-td text-right">{m.active_loans}</td>
                <td className="table-td text-right">{m.pending_loan_requests}</td>
                <td className="table-td">
                  <button onClick={() => window.open(`/api/statements/member/${m.email}/`)} className="text-brand-600 hover:text-brand-900 text-sm font-medium mr-4">Statement</button>
                  {m.role !== "admin" && (
                    <button onClick={() => exitMember(m.email)} className="text-red-600 hover:text-red-900 text-sm font-medium">Exit</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}