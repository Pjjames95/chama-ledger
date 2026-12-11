import { useState, useEffect } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { formatKES } from "../utils";

export default function Mchezo() {
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState(null);
  const [amount, setAmount] = useState("");
  const [history, setHistory] = useState([]);
  const [role, setRole] = useState(null);

  const fetchHistory = () => {
    api.get("/mchezo/history/").then(res => setHistory(res.data)).catch(() => {});
  };

  useEffect(() => {
    api.get("/group/").then(res => setRole(res.data.my_role));
    fetchHistory();
  }, []);

  const handleSpin = async () => {
    setSpinning(true);
    setResult(null);
    try {
      setTimeout(async () => {
        const res = await api.post("/mchezo/spin/", { amount_kes: amount });
        setResult(res.data);
        setSpinning(false);
        fetchHistory(); // refresh list
      }, 1500);
    } catch (err) {
      alert("Error: " + err.message);
      setSpinning(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto mt-6">
        <h1 className="text-3xl font-bold mb-2 text-center">Mchezo (Merry-Go-Round)</h1>
        <p className="text-gray-500 mb-8 text-center">Randomly select a member for the payout.</p>

        {role === "admin" && (
          <div className="card bg-linear-to-br from-indigo-50 to-purple-50 ring-indigo-200 mb-8">
            <div className="text-center mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">Payout Amount (KES)</label>
              <input type="number" className="input-field text-center text-xl max-w-xs mx-auto" placeholder="e.g. 5000" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>

            <div className="text-center">
              <button onClick={handleSpin} disabled={spinning || !amount} className="btn btn-primary w-48 h-12 text-lg rounded-full shadow-lg">
                {spinning ? "Spinning..." : "SPIN THE WHEEL"}
              </button>
            </div>

            {result && (
              <div className="mt-8 p-6 bg-white rounded-xl shadow-md border-2 border-brand-500 text-center animate-bounce">
                <p className="text-sm text-gray-500 mb-1">Winner (Season {result.season})</p>
                <h2 className="text-3xl font-extrabold text-brand-600 mb-2">{result.winner_name}</h2>
                <p className="text-gray-600">{result.winner_email}</p>
              </div>
            )}
          </div>
        )}

        <div className="card">
          <h2 className="text-xl font-bold mb-4">Past Winners</h2>
          <div className="space-y-3">
            {history.length === 0 ? <p className="text-gray-500 text-sm">No winners yet.</p> : 
             history.map(h => (
              <div key={h.id} className="flex justify-between items-center p-3 bg-gray-50 rounded border">
                <div>
                  <p className="font-semibold text-gray-800">{h.member_name}</p>
                  <p className="text-xs text-gray-500">Season {h.season} · {new Date(h.selected_at).toLocaleDateString()}</p>
                </div>
                <span className="text-brand-600 font-bold">Winner</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}