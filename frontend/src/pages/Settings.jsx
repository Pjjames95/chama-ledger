import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

export default function Settings() {
  const [group, setGroup] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [logs, setLogs] = useState([]);
  const [form, setForm] = useState({});
  const [message, setMessage] = useState("");

  useEffect(() => {
    api.get("/group/").then((res) => {
      setGroup(res.data.group);
      setMyRole(res.data.my_role);
      setForm(res.data.group);
    });
    api.get("/group/settings/logs/").then((res) => setLogs(res.data)).catch(() => {});
  }, []);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSave = async () => {
    setMessage("");
    try {
      const res = await api.patch("/group/settings/", form);
      setGroup(res.data);
      const logsRes = await api.get("/group/settings/logs/");
      setLogs(logsRes.data);
      setMessage("Settings saved successfully.");
    } catch (err) {
      setMessage("Save failed: " + JSON.stringify(err.response?.data || err.message));
    }
  };

  if (!group) return <Layout><p>Loading...</p></Layout>;

  const isAdmin = myRole === "admin";

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Group Settings</h1>
        {isAdmin && <button onClick={handleSave} className="btn-primary">Save Changes</button>}
      </div>
      
      {message && <div className={`p-4 mb-4 rounded-md ${message.includes("failed") ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{message}</div>}

      <div className="card mb-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Group Name</label>
            <input name="name" value={form.name || ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Monthly Contribution (Minor Units)</label>
            <input type="number" name="monthly_contribution_minor" value={form.monthly_contribution_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Welfare Fee (Minor Units)</label>
            <input type="number" name="welfare_fee_minor" value={form.welfare_fee_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Fine Amount (Minor Units)</label>
            <input type="number" name="fine_amount_minor" value={form.fine_amount_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Loan Interest Rate (%)</label>
            <input type="number" step="0.01" name="loan_interest_rate" value={form.loan_interest_rate ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Loan Interest Type</label>
            <select name="loan_interest_type" value={form.loan_interest_type || "reducing"} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100">
              <option value="reducing">Reducing balance</option>
              <option value="flat">Flat per month</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Penalty Rate (%)</label>
            <input type="number" step="0.01" name="penalty_rate" value={form.penalty_rate ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Repayment Frequency</label>
            <select name="repayment_frequency" value={form.repayment_frequency || "monthly"} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100">
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="card overflow-hidden p-0">
          <div className="p-6 border-b border-gray-200">
            <h3 className="text-lg font-semibold">Recent Settings Changes</h3>
          </div>
          <table className="min-w-full divide-y divide-gray-300">
            <thead className="bg-gray-50">
              <tr>
                <th className="table-th">When</th>
                <th className="table-th">By</th>
                <th className="table-th">Field</th>
                <th className="table-th">Old</th>
                <th className="table-th">New</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="table-td">{new Date(log.changed_at).toLocaleString()}</td>
                  <td className="table-td">{log.changed_by_email}</td>
                  <td className="table-td font-mono text-xs">{log.field_name}</td>
                  <td className="table-td text-red-500">{log.old_value}</td>
                  <td className="table-td text-green-600 font-medium">{log.new_value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Layout>
  );
}