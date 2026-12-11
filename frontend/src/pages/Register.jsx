import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api";

export default function Register() {
  const [form, setForm] = useState({ email: "", full_name: "", phone_number: "", password: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api.post("/auth/register/", form);
      setSuccess(true);
    } catch (err) {
      setError(JSON.stringify(err.response?.data) || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="card max-w-md w-full text-center">
          <div className="h-14 w-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto mb-4 text-3xl">✓</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Registration Received</h2>
          <p className="text-gray-600 mb-6 text-sm leading-relaxed">
            Your account has been created successfully. 
            Please wait for the group treasurer to approve your membership before you can log in.
          </p>
          <Link to="/login" className="btn btn-primary w-full">Back to Login</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 card">
        <div>
          <h2 className="mt-2 text-center text-3xl font-extrabold text-gray-900">Create an account</h2>
          <p className="mt-2 text-center text-sm text-gray-600">Your membership is subject to admin approval.</p>
        </div>
        <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div>
            <label className="form-label">Full Name</label>
            <input name="full_name" type="text" required className="input-field" value={form.full_name} onChange={handleChange} />
          </div>
          <div>
            <label className="form-label">Email address</label>
            <input name="email" type="email" required className="input-field" value={form.email} onChange={handleChange} />
          </div>
          <div>
            <label className="form-label">Phone Number</label>
            <input name="phone_number" type="text" className="input-field" value={form.phone_number} onChange={handleChange} />
          </div>
          <div>
            <label className="form-label">Password</label>
            <input name="password" type="password" required className="input-field" value={form.password} onChange={handleChange} />
          </div>
          <button type="submit" disabled={loading} className="btn btn-primary w-full mt-4">
            {loading ? "Creating Account..." : "Request to Join"}
          </button>
        </form>
        <p className="text-center text-sm text-gray-600">
          Already have an account? <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-500">Sign in</Link>
        </p>
      </div>
    </div>
  );
}