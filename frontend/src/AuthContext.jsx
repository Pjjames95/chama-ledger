import { createContext, useContext, useState, useEffect } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(localStorage.getItem("chama_token"));
  const [user, setUser] = useState(() => {
    // Read user from storage on first render
    const storedUser = localStorage.getItem("chama_user");
    return storedUser ? JSON.parse(storedUser) : null;
  });

  const login = (newToken, userData) => {
    localStorage.setItem("chama_token", newToken);
    localStorage.setItem("chama_user", JSON.stringify(userData));
    setToken(newToken);
    setUser(userData);
  };

  const logout = () => {
    localStorage.removeItem("chama_token");
    localStorage.removeItem("chama_user");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ token, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}