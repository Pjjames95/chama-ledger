import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { formatKES } from "../utils";

export default function Analytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/analytics/health/")
      .then(res => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Layout><p>Analyzing financial data...</p></Layout>;
  if (!data) return <Layout><p>Failed to load analytics.</p></Layout>;

  // Helper for progress bars
  const MetricBar = ({ label, value, color, suffix = "" }) => (
    <div className="mb-6">
      <div className="flex justify-between text-sm mb-1">
        <span className="font-medium text-gray-700">{label}</span>
        <span className="font-bold text-gray-900">{value}{suffix}</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div className={`h-2.5 rounded-full ${color}`} style={{ width: `${Math.min(value, 100)}%` }}></div>
      </div>
    </div>
  );

  return (
    <Layout>
      <div className="mb-8">
        <h1 className="text-2xl font-bold">Financial Health Assessment</h1>
        <p className="text-gray-500 mt-1">Key metrics to evaluate the Chama's financial stability.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Loan Performance */}
        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <span>🏦</span> Loan Performance
          </h2>
          <MetricBar label="Loan Recovery Rate" value={data.recovery_rate_percent} color="bg-brand-500" suffix="%" />
          <MetricBar label="Default Rate" value={data.default_rate_percent} color="bg-red-500" suffix="%" />
          
          <div className="grid grid-cols-2 gap-4 mt-6 pt-4 border-t border-gray-100">
            <div>
              <p className="text-xs text-gray-500 uppercase">Total Disbursed</p>
              <p className="font-bold text-gray-900 money-text">{formatKES(data.total_disbursed_minor)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">Total Repaid</p>
              <p className="font-bold text-green-600 money-text">{formatKES(data.total_repaid_minor)}</p>
            </div>
          </div>
        </div>

        {/* Group Liquidity & Compliance */}
        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <span>💧</span> Liquidity & Compliance
          </h2>
          <MetricBar label="Contribution Compliance (This Month)" value={data.compliance_rate_percent} color="bg-green-500" suffix="%" />
          
          <div className="grid grid-cols-2 gap-4 mt-6 pt-4 border-t border-gray-100">
            <div>
              <p className="text-xs text-gray-500 uppercase">Total Savings</p>
              <p className="font-bold text-gray-900 money-text">{formatKES(data.total_savings_minor)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">Active Loans</p>
              <p className="font-bold text-blue-600">{data.active_loans}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">Defaulted Loans</p>
              <p className="font-bold text-red-600">{data.defaulted_loans}</p>
            </div>
          </div>
        </div>

        {/* AI Insight Box (Optional but impressive) */}
        <div className="lg:col-span-2 card bg-brand-50 border border-brand-100">
          <div className="flex gap-4">
            <div className="text-4xl">💡</div>
            <div>
              <h3 className="font-bold text-brand-900 mb-1">Automated Insights</h3>
              <p className="text-sm text-brand-800 leading-relaxed">
                {data.recovery_rate_percent > 80 
                  ? "Loan recovery is healthy. The group is effectively collecting its debts."
                  : "Loan recovery is below target. Administrators should review overdue loans and consider stricter guarantor rules."}
                {" "}
                {data.compliance_rate_percent < 80
                  ? "Contribution compliance is lagging this month. Send reminders to members."
                  : "Members are actively meeting their contribution obligations."}
              </p>
            </div>
          </div>
        </div>

      </div>
    </Layout>
  );
}