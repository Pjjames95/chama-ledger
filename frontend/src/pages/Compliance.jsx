import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { formatKES } from "../utils";
import { useToast } from "../ToastContext";

export default function Compliance() {
  const [data, setData] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    // 1. First, check the user's role
    api.get("/group/")
      .then((res) => {
        const userRole = res.data.my_role;
        setRole(userRole);

        // 2. Only fetch compliance data if the user is an admin
        if (userRole === "admin") {
          return api.get("/obligations/compliance/").then((r) => setData(r.data));
        }
      })
      .catch(() => showToast("Failed to load data.", "error"))
      .finally(() => setLoading(false));
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await api.post("/obligations/generate/", { type: "monthly" });
      showToast(res.data.message, "success");
      // Refresh data
      const freshData = await api.get("/obligations/compliance/");
      setData(freshData.data);
    } catch (err) {
      showToast("Failed to generate obligations.", "error");
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="animate-pulse space-y-6">
          <div className="h-10 bg-gray-200 rounded w-1/4"></div>
          <div className="h-32 bg-gray-200 rounded-xl"></div>
          <div className="h-64 bg-gray-200 rounded-xl"></div>
        </div>
      </Layout>
    );
  }

  // 3. If not admin, show an Access Denied message
  if (role !== "admin") {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto mt-12 text-center">
          <div className="card bg-red-50 border border-red-200">
            <span className="text-5xl mb-4 block">🚫</span>
            <h1 className="text-2xl font-bold text-red-800 mb-2">Access Denied</h1>
            <p className="text-red-600">
              You do not have permission to view group compliance. This page is restricted to administrators.
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  // 4. If admin but no data generated yet
  if (!data) {
    return (
      <Layout>
        <div className="flex justify-between items-end mb-6">
          <div>
            <h1 className="text-2xl font-bold">Contribution Compliance</h1>
          </div>
        </div>
        <div className="card bg-gray-50 border border-dashed border-gray-300 text-center py-12">
          <p className="text-gray-500 mb-4">No obligations have been generated for this period.</p>
          <button onClick={handleGenerate} disabled={generating} className="btn btn-primary">
            {generating ? "Generating..." : "Generate Monthly Obligations"}
          </button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="flex justify-between items-end mb-6">
        <div>
          <h1 className="text-2xl font-bold">Contribution Compliance</h1>
          <p className="text-gray-500 mt-1">Period: {data.period_start} to {data.period_end}</p>
        </div>
        <button onClick={handleGenerate} disabled={generating} className="btn btn-secondary">
          {generating ? "Generating..." : "Generate Monthly Obligations"}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="card bg-brand-50 border-brand-100">
          <p className="text-brand-800 text-sm font-medium">Group Compliance Rate</p>
          <p className="text-3xl font-extrabold text-brand-600 mt-1">{data.compliance_rate}%</p>
        </div>
        <div className="card">
          <p className="text-gray-500 text-sm font-medium">Total Expected</p>
          <p className="text-2xl font-bold text-gray-900 mt-1 money-text">{formatKES(data.total_expected)}</p>
        </div>
        <div className="card">
          <p className="text-gray-500 text-sm font-medium">Total Paid</p>
          <p className="text-2xl font-bold text-green-600 mt-1 money-text">{formatKES(data.total_paid)}</p>
        </div>
      </div>

      <div className="table-wrapper">
        <table className="table-base">
          <thead>
            <tr>
              <th className="table-th">Member</th>
              <th className="table-th text-right">Expected</th>
              <th className="table-th text-right">Paid</th>
              <th className="table-th text-right">Balance</th>
              <th className="table-th">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.members.map((m) => (
              <tr key={m.member_email} className="hover:bg-gray-50/50">
                <td className="table-td">
                  <div className="font-medium text-gray-900">{m.member_name}</div>
                  <div className="text-xs text-gray-500">{m.member_email}</div>
                </td>
                <td className="table-td text-right money-text">{formatKES(m.total_expected)}</td>
                <td className="table-td text-right font-medium text-green-600 money-text">{formatKES(m.total_paid)}</td>
                <td className={`table-td text-right font-medium money-text ${m.balance > 0 ? "text-red-600" : "text-gray-500"}`}>
                  {formatKES(m.balance)}
                </td>
                <td className="table-td">
                  <StatusBadge status={m.status.toLowerCase()} />
                </td>
              </tr>
            ))}
            {data.members.length === 0 && (
              <tr><td colSpan="5" className="table-td text-center py-8 text-gray-500">No obligations generated for this period.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}