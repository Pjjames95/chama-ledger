import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../AuthContext";

export default function Register() {
  const [form, setForm] = useState({ email: "", full_name: "", phone_number: "", password: "" });
  const [error, setError] = useState("");
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await api.post("/auth/register/", form);
      login(res.data.token, res.data.user);
      navigate("/dashboard");
    } catch (err) {
      setError(JSON.stringify(err.response?.data) || "Registration failed.");
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: "60px auto", fontFamily: "sans-serif" }}>
      <h2>Chama Ledger — Register</h2>
      {error && <p style={{ color: "red" }}>{error}</p>}
      <form onSubmit={handleSubmit}>
        {["email", "full_name", "phone_number", "password"].map((field) => (
          <input
            key={field}
            name={field}
            type={field === "password" ? "password" : field === "email" ? "email" : "text"}
            placeholder={field.replace("_", " ")}
            value={form[field]}
            onChange={handleChange}
            required={field !== "phone_number"}
            style={{ display: "block", width: "100%", marginBottom: 8, padding: 8 }}
          />
        ))}
        <button type="submit" style={{ padding: "8px 16px" }}>Register</button>
      </form>
      <p>Have an account? <Link to="/login">Login</Link></p>
    </div>
  );
}