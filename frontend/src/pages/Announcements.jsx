import { useState } from "react";
import api from "../api";
import Layout from "../components/Layout";

export default function Announcements() {
  const [form, setForm] = useState({ title: "", message: "", type: "general", date: "" });
  const [msg, setMsg] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/notifications/send/", form);
      setMsg("Announcement sent successfully!");
      setForm({ title: "", message: "", type: "general", date: "" });
    } catch (err) {
      setMsg("Failed to send.");
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold mb-6">Announcements & Meetings</h1>
        {msg && <div className="bg-green-50 text-green-700 p-3 rounded mb-4">{msg}</div>}
        
        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Announcement Type</label>
              <select className="input-field" value={form.type} onChange={e => setForm({...form, type: e.target.value})}>
                <option value="general">General Message</option>
                <option value="meeting">Meeting Schedule</option>
                <option value="loan_due">Loan Due Reminder</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Title</label>
              <input required className="input-field" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
            </div>
            {form.type === "meeting" && (
              <div>
                <label className="block text-sm font-medium mb-1">Meeting Date & Time</label>
                <input type="datetime-local" required className="input-field" value={form.date} onChange={e => setForm({...form, date: e.target.value})} />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium mb-1">Message</label>
              <textarea required rows={4} className="input-field" value={form.message} onChange={e => setForm({...form, message: e.target.value})} />
            </div>
            <button type="submit" className="btn btn-primary">Send Broadcast</button>
          </form>
        </div>
      </div>
    </Layout>
  );
}