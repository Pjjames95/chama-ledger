import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";
import Layout from "../components/Layout";
import { formatKES } from "../utils";

export default function Dashboard() {
  const [group, setGroup] = useState(null);
  const [totals, setTotals] = useState(null);
  const [mine, setMine] = useState([]);
  const [balance, setBalance] = useState(null);
  const [nextDue, setNextDue] = useState(null);
  const [obligation, setObligation] = useState(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [groupRes, totalsRes, mineRes, nextDueRes, obligationRes] = await Promise.all([
          api.get("/group/"),
          api.get("/group/totals/"),
          api.get("/contributions/mine/"),
          api.get("/loans/next-due/").catch(() => ({ data: null })),
          api.get("/obligations/mine/").catch(() => ({ data: null })),
        ]);
        setGroup(groupRes.data);
        setTotals(totalsRes.data);
        setMine(mineRes.data);
        setNextDue(nextDueRes.data);
        setObligation(obligationRes.data);
      } catch (err) {
        console.error("Dashboard load failed", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (user?.email) {
      api.get(`/balance/${user.email}/`).then((res) => setBalance(res.data)).catch(() => {});
    }
  }, [user]);

  if (loading) {
    return (
      <Layout>
        <div className="animate-pulse space-y-8">
          <div className="h-10 bg-gray-200 rounded w-1/4"></div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => <div key={n} className="h-32 bg-gray-200 rounded-xl"></div>)}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="h-64 bg-gray-200 rounded-xl lg:col-span-2"></div>
            <div className="h-64 bg-gray-200 rounded-xl"></div>
          </div>
        </div>
      </Layout>
    );
  }

  const isAdmin = group?.my_role === "admin";

  return (
    <Layout>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Dashboard</h1>
          {group && <p className="text-gray-500 mt-1 text-lg">{group.group.name}</p>}
        </div>
        <div className="flex gap-2">
          <button onClick={() => navigate("/pay")} className="btn-primary">Pay via M-Pesa</button>
          <button onClick={() => navigate("/loans")} className="btn-secondary">Manage Loans</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="card bg-gradient-to-br from-brand-600 to-brand-900 text-white ring-0 relative overflow-hidden">
          <p className="text-brand-100 font-medium text-sm tracking-wide uppercase">My Savings</p>
          <p className="text-3xl lg:text-4xl font-extrabold mt-2 money-text">{balance ? formatKES(balance.savings_minor) : "..."}</p>
          <p className="text-xs text-brand-100 mt-4 border-t border-brand-500/30 pt-2">Shares + Welfare</p>
        </div>

        {isAdmin && totals ? (
          <div className="card border border-gray-200 shadow-sm">
            <p className="text-gray-500 text-sm font-medium">Group Cash on Hand</p>
            <p className="text-2xl lg:text-3xl font-bold text-gray-900 mt-2 money-text">{formatKES(totals.cash_on_hand_minor)}</p>
            <p className="text-xs text-gray-500 mt-4 pt-2 border-t border-gray-100">Available for lending</p>
          </div>
        ) : nextDue?.next_due ? (
          <div className="card bg-white border-l-4 border-warning-500 shadow-sm">
            <p className="text-gray-500 text-sm font-medium">Next Loan Installment</p>
            <p className="text-2xl lg:text-3xl font-bold text-gray-900 mt-2 money-text">{formatKES(nextDue.next_due.principal_due_minor + nextDue.next_due.interest_due_minor + nextDue.next_due.penalty_accrued_minor)}</p>
            <p className="text-xs text-warning-500 font-medium mt-4 pt-2 border-t border-gray-100">Due: {nextDue.next_due.due_date}</p>
          </div>
        ) : (
          <div className="card border border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center">
             <p className="text-sm text-gray-500">No active loans</p>
          </div>
        )}

        {!isAdmin && obligation && (
          <button 
            onClick={() => navigate("/my-obligations")}
            className={`card border-l-4 shadow-sm text-left hover:shadow-md transition-all ${obligation.balance > 0 ? "border-red-500 bg-red-50/30" : "border-green-500"}`}
          >
            <div className="flex justify-between items-start w-full">
              <div>
                <p className="text-gray-500 text-sm font-medium">My Monthly Obligation</p>
                <p className={`text-2xl lg:text-3xl font-bold mt-2 money-text ${obligation.balance > 0 ? "text-red-600" : "text-green-600"}`}>
                  {obligation.balance > 0 ? formatKES(obligation.balance) + " Due" : "Fully Paid"}
                </p>
                <p className="text-xs text-gray-500 mt-4 pt-2 border-t border-gray-100">
                  Due Date: {obligation.due_date}
                </p>
              </div>
              <span className="text-gray-400 text-xl mt-1">&rarr;</span>
            </div>
          </button>
        )}

        <div className="card border border-gray-200 shadow-sm">
          <p className="text-gray-500 text-sm font-medium">Group Outstanding Loans</p>
          <p className="text-2xl lg:text-3xl font-bold text-red-600 mt-2 money-text">{totals ? formatKES(totals.outstanding_loans_minor) : "..."}</p>
          <p className="text-xs text-gray-500 mt-4 pt-2 border-t border-gray-100">Current debt in group</p>
        </div>

        <div className={`card border border-gray-200 shadow-sm ${!isAdmin && obligation ? "hidden lg:block" : ""}`}>
          <p className="text-gray-500 text-sm font-medium">Total Group Investments</p>
          <p className="text-2xl lg:text-3xl font-bold text-brand-600 mt-2 money-text">{totals ? formatKES(totals.total_shares_minor + totals.total_welfare_minor) : "..."}</p>
          <p className="text-xs text-gray-500 mt-4 pt-2 border-t border-gray-100">See Investments page</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-gray-900">Recent Contributions</h3>
            <button onClick={() => navigate("/contributions")} className="text-sm text-brand-600 font-medium hover:text-brand-800 transition-colors">View All &rarr;</button>
          </div>
          {mine.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500 text-sm">You haven't made any contributions yet.</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {mine.slice(0, 5).map((c) => (
                <li key={c.id} className="py-3 flex justify-between items-center hover:bg-gray-50 px-2 -mx-2 rounded transition-colors">
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center ${c.amount_minor < 0 ? "bg-red-100 text-red-600" : "bg-green-100 text-green-600"}`}>
                      {c.amount_minor < 0 ? "↓" : "↑"}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900 capitalize">{c.entry_type.replace('_', ' ')}</p>
                      <p className="text-xs text-gray-500">{new Date(c.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <span className={`text-sm font-bold money-text ${c.amount_minor < 0 ? "text-red-600" : "text-green-600"}`}>{c.amount_display}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-1 card bg-gray-50 border border-gray-200">
           <h3 className="text-lg font-bold text-gray-900 mb-4">Quick Actions</h3>
           <div className="space-y-3">
             <button onClick={() => navigate("/pay")} className="w-full flex items-center justify-between p-4 bg-white rounded-xl shadow-sm border border-gray-200 hover:border-brand-500 hover:shadow-md transition-all group">
               <div className="flex items-center gap-3">
                 <div className="h-10 w-10 rounded-full bg-brand-50 flex items-center justify-center text-brand-600 group-hover:bg-brand-600 group-hover:text-white transition-colors">💸</div>
                 <div className="text-left">
                   <p className="text-sm font-bold text-gray-900">Pay via M-Pesa</p>
                   <p className="text-xs text-gray-500">Contribute or repay</p>
                 </div>
               </div>
               <span className="text-gray-400 group-hover:text-brand-600">&rarr;</span>
             </button>
             <button onClick={() => navigate("/mchezo")} className="w-full flex items-center justify-between p-4 bg-white rounded-xl shadow-sm border border-gray-200 hover:border-brand-500 hover:shadow-md transition-all group">
               <div className="flex items-center gap-3">
                 <div className="h-10 w-10 rounded-full bg-orange-50 flex items-center justify-center text-orange-600 group-hover:bg-orange-500 group-hover:text-white transition-colors">🎲</div>
                 <div className="text-left">
                   <p className="text-sm font-bold text-gray-900">Mchezo Winners</p>
                   <p className="text-xs text-gray-500">Round payouts</p>
                 </div>
               </div>
               <span className="text-gray-400 group-hover:text-brand-600">&rarr;</span>
             </button>
             {obligation && obligation.balance > 0 && (
               <button onClick={() => navigate("/pay")} className="w-full flex items-center justify-between p-4 bg-red-50 rounded-xl shadow-sm border border-red-200 hover:border-red-400 hover:shadow-md transition-all group">
                 <div className="flex items-center gap-3">
                   <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center text-red-600 group-hover:bg-red-600 group-hover:text-white transition-colors">⚠️</div>
                   <div className="text-left">
                     <p className="text-sm font-bold text-red-900">Clear Outstanding</p>
                     <p className="text-xs text-red-700">{formatKES(obligation.balance)} due</p>
                   </div>
                 </div>
                 <span className="text-red-400 group-hover:text-red-600">&rarr;</span>
               </button>
             )}
           </div>
        </div>
      </div>
    </Layout>
  );
}