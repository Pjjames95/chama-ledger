import { useState } from "react";
import api from "../api";
import { useAuth } from "../AuthContext";
import Layout from "../components/Layout";

export default function Profile() {
  const { user, login, token } = useAuth();
  const [form, setForm] = useState({ full_name: user?.full_name || "", phone_number: user?.phone_number || "" });
  const [passwords, setPasswords] = useState({ current: "", new: "" });
  const [msg, setMsg] = useState({ text: "", type: "" });

  const updateProfile = async (e) => {
    e.preventDefault();
    try {
      const res = await api.patch("/auth/profile/", form);
      login(token, res.data); // Update context
      setMsg({ text: "Profile updated successfully.", type: "success" });
    } catch (err) {
      setMsg({ text: "Failed to update profile.", type: "error" });
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api.post("/auth/change-password/", { new_password: passwords.new });
      setMsg({ text: "Password changed successfully.", type: "success" });
      setPasswords({ current: "", new: "" });
    } catch (err) {
      setMsg({ text: err.response?.data?.detail || "Failed to change password.", type: "error" });
    }
  };

  return (
    <Layout>
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold mb-6">My Profile</h1>
        
        {msg.text && (
          <div className={`p-3 rounded mb-4 text-sm ${msg.type === "success" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
            {msg.text}
          </div>
        )}

        <div className="card mb-6">
          <h2 className="text-lg font-semibold mb-4">Personal Information</h2>
          <form onSubmit={updateProfile} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Email (Cannot be changed)</label>
              <input disabled className="input-field bg-gray-100 cursor-not-allowed" value={user?.email || ""} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Full Name</label>
              <input required className="input-field" value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone Number</label>
              <input className="input-field" value={form.phone_number} onChange={e => setForm({...form, phone_number: e.target.value})} />
            </div>
            <button type="submit" className="btn btn-primary">Update Profile</button>
          </form>
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Change Password</h2>
          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">New Password</label>
              <input type="password" required className="input-field" value={passwords.new} onChange={e => setPasswords({...passwords, new: e.target.value})} />
            </div>
            <button type="submit" className="btn btn-primary">Change Password</button>
          </form>
        </div>
      </div>
    </Layout>
  );
}