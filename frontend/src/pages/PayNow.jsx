import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

export default function PayNow() {
  const [form, setForm] = useState({ entry_type: "share", amount_minor: 0, phone_number: "" });
  const [phase, setPhase] = useState("idle");  // idle | sent | success | failed
  const [receipt, setReceipt] = useState(null);
  const navigate = useNavigate();

  const pay = async (e) => {
    e.preventDefault();
    setPhase("sending");
    try {
      const res = await api.post("/stk/initiate/", {
  ...form, amount_minor: Math.round(Number(form.amount_minor) * 100),
});
      setPhase("sent");
      poll(res.data.checkout_request_id);
    } catch (err) {
      setPhase("failed");
      alert(JSON.stringify(err.response?.data));
    }
  };

  const poll = (id) => {
    let tries = 0;
    const interval = setInterval(async () => {
      tries++;
      const r = await api.get(`/stk/status/${id}/`);
      if (r.data.status !== "pending") {
        clearInterval(interval);
        setPhase(r.data.status);
        setReceipt(r.data.mpesa_receipt);
      } else if (tries > 40) {   // 2 min timeout
        clearInterval(interval);
        setPhase("timeout");
      }
    }, 3000);
  };

  return (
    <div style={{ maxWidth: 500, margin: "40px auto", fontFamily: "sans-serif" }}>
      <button onClick={() => navigate("/dashboard")}>← Dashboard</button>
      <h2>Pay with M-Pesa</h2>
      {phase === "idle" && (
        <form onSubmit={pay}>
          <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })}>
            <option value="share">Shares</option>
            <option value="welfare">Welfare</option>
            <option value="loan_repayment">Loan repayment</option>
          </select><br />
          <input type="number" placeholder="Amount (minor units)" value={form.amount_minor}
                 onChange={(e) => setForm({ ...form, amount_minor: e.target.value })} required /><br />
          <input placeholder="Phone (0712...)" value={form.phone_number}
                 onChange={(e) => setForm({ ...form, phone_number: e.target.value })} required /><br />
          <button type="submit">Pay with M-Pesa</button>
        </form>
      )}
      {phase === "sent" && <p>Check your phone. Enter your M-Pesa PIN to confirm…</p>}
      {phase === "success" && <p style={{ color: "green" }}>Payment confirmed. Receipt: {receipt}</p>}
      {phase === "failed" && <p style={{ color: "crimson" }}>Payment failed. Please try again.</p>}
      {phase === "timeout" && <p>No response from M-Pesa. Check your M-Pesa messages, then contact the treasurer.</p>}
    </div>
  );
}