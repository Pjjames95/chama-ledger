import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

export default function Journal() {
  const [entries, setEntries] = useState([]);
  const [totals, setTotals] = useState(null);
  const [filter, setFilter] = useState({ type: "", member: "" });
  const navigate = useNavigate();

  const load = () => {
    const params = new URLSearchParams();
    if (filter.type) params.append("type", filter.type);
    if (filter.member) params.append("member", filter.member);
    api.get(`/journal/?${params.toString()}`).then((res) => setEntries(res.data));
    api.get("/group/totals/").then((res) => setTotals(res.data));
  };

  useEffect(load, []);

  return (
    <div style={{ maxWidth: 900, margin: "40px auto", fontFamily: "sans-serif" }}>
      <button onClick={() => navigate("/dashboard")}>← Dashboard</button>
      <h2>Journal</h2>
      {totals && (
        <ul>
          <li>Cash on hand: KES {(totals.cash_on_hand_minor / 100).toFixed(2)}</li>
          <li>Outstanding loans: KES {(totals.outstanding_loans_minor / 100).toFixed(2)}</li>
          <li>Penalties collected: KES {(totals.penalties_collected_minor / 100).toFixed(2)}</li>
        </ul>
      )}

      <div style={{ marginBottom: 12 }}>
        <input
          placeholder="Filter by member email"
          value={filter.member}
          onChange={(e) => setFilter({ ...filter, member: e.target.value })}
        />
        <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
          <option value="">All types</option>
          <option value="share">Share</option>
          <option value="welfare">Welfare</option>
          <option value="fine">Fine</option>
          <option value="mchezo">Mchezo</option>
          <option value="loan_disbursement">Loan disbursement</option>
          <option value="loan_repayment">Loan repayment</option>
          <option value="penalty">Penalty</option>
          <option value="reversal">Reversal</option>
        </select>
        <button onClick={load}>Apply</button>
      </div>

      <table cellPadding={6} style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #ccc" }}>
            <th align="left">When</th>
            <th align="left">Type</th>
            <th align="left">Member</th>
            <th align="right">Amount (KES)</th>
            <th align="left">Status</th>
            <th align="left">By</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.created_at).toLocaleString()}</td>
              <td>{e.entry_type}</td>
              <td>{e.member_email || "-"}</td>
              <td align="right" style={{ color: e.amount_minor < 0 ? "crimson" : "green" }}>
                {e.amount_display}
              </td>
              <td>{e.status}</td>
              <td>{e.created_by_email}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}