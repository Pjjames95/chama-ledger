import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import { useToast } from "../ToastContext";

export default function Settings() {
  const [group, setGroup] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [logs, setLogs] = useState([]);
  const [form, setForm] = useState({});
  const { showToast } = useToast();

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
    try {
      const res = await api.patch("/group/settings/", form);
      setGroup(res.data);
      const logsRes = await api.get("/group/settings/logs/");
      setLogs(logsRes.data);
      showToast("Group settings saved successfully.", "success");
    } catch (err) {
      showToast("Failed to save settings.", "error");
    }
  };

  if (!group) return <Layout><p className="p-8">Loading...</p></Layout>;

  const isAdmin = myRole === "admin";

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Group Settings</h1>
          <p className="text-gray-500 mt-1">Configure the group's financial rules and expectations.</p>
        </div>
        {isAdmin && <button onClick={handleSave} className="btn btn-primary">Save Changes</button>}
      </div>

      <div className="card mb-8">
        <h2 className="text-lg font-semibold mb-4">Obligation Settings</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-6">
          <div>
            <label className="form-label">Monthly Shares Obligation (KES)</label>
            <input type="number" name="monthly_contribution_minor" value={form.monthly_contribution_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
            <p className="text-xs text-gray-500 mt-1">The minimum expected Shares contribution per member each month.</p>
          </div>
          <div>
            <label className="form-label">Monthly Welfare Obligation (KES)</label>
            <input type="number" name="welfare_fee_minor" value={form.welfare_fee_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
            <p className="text-xs text-gray-500 mt-1">The fixed welfare fee expected per member each month.</p>
          </div>
          <div>
            <label className="form-label">Contribution Due Day (1-31)</label>
            <input type="number" min="1" max="31" name="contribution_due_day" value={form.contribution_due_day ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
            <p className="text-xs text-gray-500 mt-1">The day of the month members are expected to pay by.</p>
          </div>
        </div>
      </div>

      <div className="card mb-8">
        <h2 className="text-lg font-semibold mb-4">Loan Rules</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-x-8 gap-y-6">
          <div>
            <label className="form-label">Interest Rate (%)</label>
            <input type="number" step="0.01" name="loan_interest_rate" value={form.loan_interest_rate ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="form-label">Interest Type</label>
            <select name="loan_interest_type" value={form.loan_interest_type || "reducing"} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100">
              <option value="reducing">Reducing balance</option>
              <option value="flat">Flat per month</option>
            </select>
          </div>
          <div>
            <label className="form-label">Penalty Rate (%)</label>
            <input type="number" step="0.01" name="penalty_rate" value={form.penalty_rate ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
          </div>
          <div>
            <label className="form-label">Max Loan to Savings Ratio</label>
            <input type="number" step="0.1" name="max_loan_to_savings_multiplier" value={form.max_loan_to_savings_multiplier ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
            <p className="text-xs text-gray-500 mt-1">e.g. 3.0 means a member can borrow 3x their savings.</p>
          </div>
          <div>
            <label className="form-label">Require 2nd Signature Above (KES)</label>
            <input type="number" name="approval_threshold_minor" value={form.approval_threshold_minor ?? ""} onChange={handleChange} disabled={!isAdmin} className="input-field disabled:bg-gray-100" />
            <p className="text-xs text-gray-500 mt-1">Transactions above this amount require another admin's approval.</p>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="card overflow-hidden p-0">
          <div className="p-6 border-b border-gray-200">
            <h3 className="text-lg font-semibold">Recent Settings Changes</h3>
          </div>
          <table className="table-base">
            <thead>
              <tr>
                <th className="table-th">When</th>
                <th className="table-th">By</th>
                <th className="table-th">Field</th>
                <th className="table-th">Old</th>
                <th className="table-th">New</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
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