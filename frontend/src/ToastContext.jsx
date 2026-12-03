import { createContext, useContext, useState } from "react";
import { useEffect } from "react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && <ToastComponent {...toast} onClose={() => setToast(null)} />}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// Internal component
function ToastComponent({ message, type, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const bg = type === "error" ? "bg-red-600" : "bg-gray-900";
  const icon = type === "error" ? "✕" : "✓";

  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-4 rounded-xl shadow-2xl text-white ${bg} animate-in slide-in-from-bottom-5 fade-in duration-300`}>
      <span className="flex items-center justify-center w-6 h-6 rounded-full bg-white/20 text-sm">
        {icon}
      </span>
      <p className="text-sm font-medium">{message}</p>
      <button onClick={onClose} className="ml-4 text-white/60 hover:text-white">✕</button>
    </div>
  );
}