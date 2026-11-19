import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [role, setRole] = useState(null);
  const [form, setForm] = useState({ principal_minor: 0, purpose: "", term_periods: 3 });
  const [message, setMessage] = useState("");
  const navigate = useNavigate();

  const load = () => api.get("/loans/").then((r) => setLoans(r.data));

  useEffect(() => {
    api.get("/group/").then((r) => setRole(r.data.my_role));
    load();
  }, []);

  const request = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      await api.post("/loans/", { ...form, principal_minor: Number(form.principal_minor) });
      setForm({ principal_minor: 0, purpose: "", term_periods: 3 });
      setMessage("Loan requested.");
      load();
    } catch (err) {
      setMessage("Error: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  const act = async (id, action) => {
    try {
      await api.post(`/loans/${id}/${action}/`, {});
      load();
    } catch (err) {
      alert(JSON.stringify(err.response?.data));
    }
  };

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <div style={{ maxWidth: 1000, margin: "40px auto", fontFamily: "sans-serif" }}>
      <button onClick={() => navigate("/dashboard")}>← Dashboard</button>
      <h2>Loans</h2>

      {role === "member" && (
        <form onSubmit={request} style={{ border: "1px solid #ddd", padding: 12, marginBottom: 16 }}>
          <h3>Request a loan</h3>
          <input type="number" placeholder="Amount (minor units)" value={form.principal_minor}
                 onChange={(e) => setForm({ ...form, principal_minor: e.target.value })} required />{" "}
          <input placeholder="Purpose" value={form.purpose}
                 onChange={(e) => setForm({ ...form, purpose: e.target.value })} />{" "}
          <input type="number" placeholder="Term (periods)" value={form.term_periods}
                 onChange={(e) => setForm({ ...form, term_periods: e.target.value })} required />{" "}
          <button type="submit">Request</button>
          {message && <p style={{ color: message.startsWith("Error") ? "crimson" : "green" }}>{message}</p>}
        </form>
      )}

      {loans.map((l) => (
        <div key={l.id} style={{ border: "1px solid #ccc", padding: 12, marginBottom: 12 }}>
          <div>
            <strong>Loan #{l.id}</strong> — {l.member_full_name || l.member_email} — {ksh(l.principal_minor)} — <em>{l.status}</em>
          </div>
          <div style={{ fontSize: 13, color: "#555" }}>
            Rate: {l.interest_rate}% ({l.interest_type}) · Term: {l.term_periods} {l.repayment_frequency}
          </div>
          {l.installments.length > 0 && (
            <table cellPadding={4} style={{ marginTop: 8, fontSize: 13 }}>
              <thead>
                <tr><th>#</th><th>Due</th><th>Principal</th><th>Interest</th></tr>
              </thead>
              <tbody>
                {l.installments.map((i) => (
                  <tr key={i.id}>
                    <td>{i.sequence}</td>
                    <td>{i.due_date}</td>
                    <td>{i.principal_due_display}</td>
                    <td>{i.interest_due_display}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {role === "admin" && (
            <div style={{ marginTop: 8 }}>
              {l.status === "requested" && (
                <>
                  <button onClick={() => act(l.id, "approve")}>Approve</button>{" "}
                  <button onClick={() => act(l.id, "reject")}>Reject</button>
                </>
              )}
              {l.status === "approved" && (
                <button onClick={() => act(l.id, "disburse")}>Disburse</button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}