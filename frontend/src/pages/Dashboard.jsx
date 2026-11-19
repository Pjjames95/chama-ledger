import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";
import Layout from "../components/Layout";

export default function Dashboard() {
  const [group, setGroup] = useState(null);
  const [totals, setTotals] = useState(null);
  const [mine, setMine] = useState([]);
  const [balance, setBalance] = useState(null);
  const [nextDue, setNextDue] = useState(null);
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/group/").then((res) => setGroup(res.data));
    api.get("/group/totals/").then((res) => setTotals(res.data));
    api.get("/contributions/mine/").then((res) => setMine(res.data));
    api.get("/loans/next-due/").then((res) => setNextDue(res.data)).catch(() => {});
    if (user?.email) {
      api.get(`/balance/${user.email}/`).then((res) => setBalance(res.data)).catch(() => {});
    }
  }, [user]);

  const ksh = (minor) => `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 })}`;

  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        {group && <p className="text-gray-500">{group.group.name} . Logged in as {group.my_role}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="card bg-linear-to-br from-brand-500 to-brand-600 text-white">
          <p className="text-brand-100 font-medium">My Savings</p>
          <p className="text-3xl font-bold mt-2">{balance ? ksh(balance.savings_minor) : "..."}</p>
        </div>
        
        {nextDue?.next_due && (
          <div className="card bg-yellow-50 ring-yellow-200">
            <p className="text-yellow-800 font-medium">Next Loan Installment</p>
            <p className="text-2xl font-bold text-yellow-900 mt-2">
              {ksh(nextDue.next_due.principal_due_minor + nextDue.next_due.interest_due_minor + nextDue.next_due.penalty_accrued_minor)}
            </p>
            <p className="text-sm text-yellow-700 mt-1">Due: {nextDue.next_due.due_date}</p>
          </div>
        )}

        {totals && group?.my_role === "admin" && (
          <div className="card">
            <p className="text-gray-500 font-medium">Group Cash on Hand</p>
            <p className="text-3xl font-bold text-gray-900 mt-2">{ksh(totals.cash_on_hand_minor)}</p>
            <p className="text-sm text-gray-500 mt-1">Outstanding Loans: {ksh(totals.outstanding_loans_minor)}</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="text-lg font-semibold mb-4">Recent Contributions</h3>
          <ul className="divide-y divide-gray-100">
            {mine.slice(0, 5).map((c) => (
              <li key={c.id} className="py-3 flex justify-between">
                <span className="text-gray-600 capitalize">{c.entry_type}</span>
                <span className={`font-medium ${c.amount_minor < 0 ? "text-red-600" : "text-green-600"}`}>
                  {c.amount_display}
                </span>
              </li>
            ))}
          </ul>
          <button onClick={() => navigate("/contributions")} className="mt-4 text-sm text-brand-600 font-medium">View all →</button>
        </div>

        <div className="card">
          <h3 className="text-lg font-semibold mb-4">Quick Actions</h3>
          <div className="flex flex-col space-y-3">
            <button onClick={() => navigate("/pay")} className="btn-primary">Pay via M-Pesa</button>
            <button onClick={() => navigate("/loans")} className="btn-secondary">Manage Loans</button>
            {group?.my_role === "admin" && (
              <button onClick={() => navigate("/members")} className="btn-secondary">Manage Members</button>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}