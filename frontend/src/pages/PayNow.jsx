import { useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { useLocation } from "react-router-dom";

export default function PayNow() {
  // const [form, setForm] = useState({ entry_type: "share", amount_minor: "", phone_number: "" });
  const [phase, setPhase] = useState("idle");  // idle | sending | sent | success | failed | timeout
  const [receipt, setReceipt] = useState(null);


  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const preselectedLoan = queryParams.get("loan_id");

  const [form, setForm] = useState({ 
    entry_type: preselectedLoan ? "loan_repayment" : "share", 
    amount_minor: "", 
    phone_number: "" 
  });

  const pay = async (e) => {
    e.preventDefault();
    setPhase("sending");
    try {
      const res = await api.post("/stk/initiate/", {
        ...form, amount_minor: Number(form.amount_minor) * 100, // Convert KES input to minor units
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
      try {
        const r = await api.get(`/stk/status/${id}/`);
        
        // Check if Safaricom rejected or user cancelled
        if (r.data.status === "failed" || r.data.status === "cancelled") {
          clearInterval(interval);
          setPhase("failed");
          setErrorMsg(r.data.result_desc || "Payment was cancelled.");
        } else if (r.data.status === "success") {
          clearInterval(interval);
          setPhase("success");
          setReceipt(r.data.mpesa_receipt);
        } else if (tries > 40) { 
          clearInterval(interval);
          setPhase("timeout");
        }
      } catch (err) {
        clearInterval(interval);
        setPhase("failed");
      }
    }, 3000);
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto mt-12 card">
        <h2 className="text-2xl font-bold text-center mb-6">Pay via M-Pesa</h2>
        
        {phase === "idle" && (
          <form onSubmit={pay} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Payment For</label>
              <select value={form.entry_type} onChange={(e) => setForm({ ...form, entry_type: e.target.value })} className="input-field">
                <option value="share">Shares</option>
                <option value="welfare">Welfare</option>
                <option value="loan_repayment">Loan Repayment</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Amount (KES)</label>
              <input type="number" placeholder="e.g. 500" value={form.amount_minor} onChange={(e) => setForm({ ...form, amount_minor: e.target.value })} required className="input-field" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">M-Pesa Phone Number</label>
              <input placeholder="0712 345 678" value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} required className="input-field" />
            </div>
            <button type="submit" className="btn-primary w-full mt-2">Initiate Payment</button>
          </form>
        )}

        {phase === "sending" && <p className="text-center text-gray-600">Sending request to M-Pesa...</p>}
        {phase === "sent" && (
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600 mx-auto mb-4"></div>
            <p className="text-gray-800 font-medium">Check your phone</p>
            <p className="text-sm text-gray-500 mt-1">Enter your M-Pesa PIN to confirm payment.</p>
          </div>
        )}
        {phase === "success" && (
          <div className="text-center bg-green-50 p-6 rounded-lg">
            <h3 className="text-green-800 font-bold text-lg mb-2">Payment Successful</h3>
            <p className="text-sm text-green-700">Receipt Number: <span className="font-mono font-bold">{receipt}</span></p>
          </div>
        )}
        {phase === "failed" && (
          <div className="text-center bg-red-50 p-6 rounded-lg">
            <p className="text-red-800 mb-4">Payment failed or cancelled. Please try again.</p>
            <button onClick={() => setPhase("idle")} className="btn-primary">Try Again</button>
          </div>
        )}
        {phase === "timeout" && <div className="text-center bg-yellow-50 p-6 rounded-lg text-yellow-800">Request timed out. Check your M-Pesa messages and refresh.</div>}
      </div>
    </Layout>
  );
}