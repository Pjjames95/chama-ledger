import { useEffect } from "react";

export default function ConfirmDialog({ isOpen, title, message, confirmText = "Confirm", cancelText = "Cancel", onConfirm, onCancel, isDanger = true }) {
  // Handle Escape key
  useEffect(() => {
    const handleEsc = (e) => { if (e.key === "Escape") onCancel(); };
    if (isOpen) {
      document.addEventListener("keydown", handleEsc);
      document.body.style.overflow = "hidden"; // Prevent background scroll
    }
    return () => {
      document.removeEventListener("keydown", handleEsc);
      document.body.style.overflow = "auto";
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
      <div className="card max-w-sm w-full shadow-2xl" role="dialog" aria-modal="true">
        <h3 className={`text-lg font-bold mb-2 ${isDanger ? "text-red-600" : "text-gray-900"}`}>{title}</h3>
        <p className="text-sm text-gray-600 mb-6">{message}</p>
        <div className="flex justify-end gap-3">
          <button onClick={onCancel} className="btn btn-secondary">{cancelText}</button>
          <button onClick={onConfirm} className={isDanger ? "btn-danger" : "btn-primary"}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}