import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { formatKES } from "../utils";

export default function MyObligations() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.get("/obligations/history/")
      .then((res) => setHistory(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const totalOutstanding = history.reduce((sum, item) => sum + (item.balance > 0 ? item.balance : 0), 0);

  return (
    <Layout>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">My Obligations</h1>
          <p className="text-gray-500 mt-1">Track your contribution compliance over time.</p>
        </div>
        {totalOutstanding > 0 && (
          <button onClick={() => navigate("/pay")} className="btn-primary">
            Pay Outstanding Balance ({formatKES(totalOutstanding)})
          </button>
        )}
      </div>

      {totalOutstanding > 0 && (
        <div className="alert-error mb-6 flex justify-between items-center">
          <div>
            <span className="font-semibold">Action Required:</span> You have an outstanding balance of {formatKES(totalOutstanding)}.
          </div>
        </div>
      )}

      {loading ? (
        <div className="animate-pulse space-y-4">
          <div className="h-16 bg-gray-200 rounded-xl"></div>
          <div className="h-16 bg-gray-200 rounded-xl"></div>
          <div className="h-16 bg-gray-200 rounded-xl"></div>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table-base">
            <thead>
              <tr>
                <th className="table-th">Period</th>
                <th className="table-th">Due Date</th>
                <th className="table-th text-right">Expected</th>
                <th className="table-th text-right">Paid</th>
                <th className="table-th text-right">Balance</th>
                <th className="table-th">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {history.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50/50">
                  <td className="table-td font-medium text-gray-900">{row.period}</td>
                  <td className="table-td">{row.due_date}</td>
                  <td className="table-td text-right money-text">{formatKES(row.total_expected)}</td>
                  <td className="table-td text-right font-medium text-green-600 money-text">{formatKES(row.total_paid)}</td>
                  <td className={`table-td text-right font-medium money-text ${row.balance > 0 ? "text-red-600" : "text-gray-500"}`}>
                    {formatKES(row.balance)}
                  </td>
                  <td className="table-td"><StatusBadge status={row.status.toLowerCase()} /></td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan="6" className="table-td text-center py-8 text-gray-500">
                    No obligation history available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Layout>
  );
}