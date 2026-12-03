import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("chama_token");
  if (token) {
    config.headers.Authorization = `Token ${token}`;
  }
  return config;
});

// NEW: Global response interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 403 && error.response?.data?.detail?.includes("suspended")) {
      // Clear their token and force them to the suspended page
      localStorage.removeItem("chama_token");
      localStorage.removeItem("chama_user");
      window.location.href = "/suspended";
    }
    return Promise.reject(error);
  }
);

export default api;