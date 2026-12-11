import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

export default function ChangePassword() {
  const [passwords, setPasswords] = useState({ new_password: "", confirm: "" });
  const [error, setError] = useState("");
  const { user, login, token } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (passwords.new_password !== passwords.confirm) {
      return setError("Passwords do not match.");
    }
    try {
      await api.post("/auth/change-password/", { new_password: passwords.new_password });
      // Update local storage/context to remove the must_change_password flag
      login(token, { ...user, must_change_password: false });
      navigate("/dashboard");
    } catch (err) {
      setError(JSON.stringify(err.response?.data || err.message));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full card">
        <h2 className="text-2xl font-bold mb-4 text-center">Change Password</h2>
        <p className="text-sm text-gray-500 mb-6 text-center">You must change your temporary password before proceeding.</p>
        {error && <div className="bg-red-50 text-red-600 p-2 rounded mb-4 text-sm">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">New Password</label>
            <input type="password" required className="input-field" value={passwords.new_password} onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Confirm Password</label>
            <input type="password" required className="input-field" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary w-full">Update Password</button>
        </form>
      </div>
    </div>
  );
}