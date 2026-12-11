import { Link } from "react-router-dom";

export default function PendingApproval() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="card max-w-md w-full text-center shadow-lg border-t-4 border-yellow-500">
        <div className="text-5xl mb-4">⏳</div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Pending Approval</h1>
        <p className="text-gray-600 mb-6 text-sm leading-relaxed">
          Your registration was successful. Your membership is currently waiting 
          for approval by the group treasurer.
        </p>
        <p className="text-gray-500 text-xs mb-6">
          You will be notified once your account is activated. Please contact 
          your administrator if you need immediate assistance.
        </p>
        <Link to="/login" className="btn btn-primary w-full">Back to Login</Link>
      </div>
    </div>
  );
}