import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { formatKES, toMinorUnits } from "../utils";
import { useToast } from "../ToastContext";

export default function Budgets() {
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);

  const [budgetForm, setBudgetForm] = useState({ category: "", planned_amount_minor: "", month: new Date().toISOString().slice(0, 7) + "-01" });
  const [expenseForm, setExpenseForm] = useState({ category: "", description: "", amount_minor: "", date_incurred: new Date().toISOString().slice(0, 10) });
  
  const { showToast } = useToast();

  const fetchData = () => {
    Promise.all([
      api.get("/budgets/summary/"),
      api.get("/expenses/"),
      api.get("/group/")
    ]).then(([summaryRes, expensesRes, groupRes]) => {
      setSummary(summaryRes.data);
      setExpenses(expensesRes.data);
      setRole(groupRes.data.my_role);
    }).catch(() => showToast("Failed to load budget data.", "error"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateBudget = async (e) => {
    e.preventDefault();
    try {
      await api.post("/budgets/", {
        ...budgetForm,
        planned_amount_minor: toMinorUnits(budgetForm.planned_amount_minor)
      });
      showToast("Budget created.", "success");
      setBudgetForm({ ...budgetForm, category: "", planned_amount_minor: "" });
      fetchData();
    } catch (err) {
      showToast("Failed to create budget.", "error");
    }
  };

  const handleCreateExpense = async (e) => {
    e.preventDefault();
    try {
      await api.post("/expenses/", {
        ...expenseForm,
        amount_minor: toMinorUnits(expenseForm.amount_minor)
      });
      showToast("Expense recorded.", "success");
      setExpenseForm({ ...expenseForm, category: "", description: "", amount_minor: "" });
      fetchData();
    } catch (err) {
      showToast("Failed to record expense.", "error");
    }
  };

  if (loading) return <Layout><p>Loading budgets...</p></Layout>;

  return (
    <Layout>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Budgeting & Expenditure</h1>
        <p className="text-gray-500 mt-1">Track planned vs actual spending per category.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Budget Summary Column (Takes 2 spans) */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-0 overflow-hidden">
            <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-gray-900">Budget Overview ({summary?.month})</h3>
            </div>
            <table className="table-base">
              <thead>
                <tr>
                  <th className="table-th">Category</th>
                  <th className="table-th text-right">Planned</th>
                  <th className="table-th text-right">Actual</th>
                  <th className="table-th text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {summary?.summary.map(s => (
                  <tr key={s.id}>
                    <td className="table-td font-medium">{s.category}</td>
                    <td className="table-td text-right money-text">{formatKES(s.planned)}</td>
                    <td className="table-td text-right money-text">{formatKES(s.actual)}</td>
                    <td className={`table-td text-right font-bold money-text ${s.variance < 0 ? 'text-red-600' : 'text-green-600'}`}>
                      {formatKES(s.variance)}
                    </td>
                  </tr>
                ))}
                {summary?.summary.length === 0 && (
                  <tr><td colSpan="4" className="text-center py-6 text-gray-500">No budgets set for this month.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="card p-0 overflow-hidden">
            <div className="p-4 border-b border-gray-100 bg-gray-50">
              <h3 className="font-bold text-gray-900">Recent Expenses</h3>
            </div>
            <table className="table-base">
              <thead>
                <tr>
                  <th className="table-th">Date</th>
                  <th className="table-th">Description</th>
                  <th className="table-th">Category</th>
                  <th className="table-th text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {expenses.map(e => (
                  <tr key={e.id}>
                    <td className="table-td">{e.date_incurred}</td>
                    <td className="table-td font-medium">{e.description}</td>
                    <td className="table-td">{e.category}</td>
                    <td className="table-td text-right text-red-600 money-text">-{formatKES(e.amount_minor)}</td>
                  </tr>
                ))}
                {expenses.length === 0 && (
                  <tr><td colSpan="4" className="text-center py-6 text-gray-500">No expenses recorded.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Admin Forms Column */}
        {role === "admin" && (
          <div className="lg:col-span-1 space-y-6">
            <div className="card bg-gray-50 border-gray-100">
              <h3 className="font-bold mb-3">Set Budget</h3>
              <form onSubmit={handleCreateBudget} className="space-y-3">
                <input required className="input-field" placeholder="Category (e.g., Welfare)" value={budgetForm.category} onChange={e => setBudgetForm({...budgetForm, category: e.target.value})} />
                <input type="number" step="0.01" required className="input-field" placeholder="Amount (KES)" value={budgetForm.planned_amount_minor} onChange={e => setBudgetForm({...budgetForm, planned_amount_minor: e.target.value})} />
                <input type="month" required className="input-field" value={budgetForm.month.slice(0,7)} onChange={e => setBudgetForm({...budgetForm, month: e.target.value + "-01"})} />
                <button type="submit" className="btn btn-primary w-full text-sm">Save Budget</button>
              </form>
            </div>

            <div className="card bg-gray-50 border-gray-100">
              <h3 className="font-bold mb-3">Record Expense</h3>
              <form onSubmit={handleCreateExpense} className="space-y-3">
                <input required className="input-field" placeholder="Description (e.g., Chair hire)" value={expenseForm.description} onChange={e => setExpenseForm({...expenseForm, description: e.target.value})} />
                <input required className="input-field" placeholder="Category (matches budget)" value={expenseForm.category} onChange={e => setExpenseForm({...expenseForm, category: e.target.value})} />
                <input type="number" step="0.01" required className="input-field" placeholder="Amount (KES)" value={expenseForm.amount_minor} onChange={e => setExpenseForm({...expenseForm, amount_minor: e.target.value})} />
                <input type="date" required className="input-field" value={expenseForm.date_incurred} onChange={e => setExpenseForm({...expenseForm, date_incurred: e.target.value})} />
                <button type="submit" className="btn btn-secondary w-full text-sm">Record Expense</button>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}