import { Link } from "react-router-dom";

export default function Suspended() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="card max-w-md w-full text-center shadow-lg border-t-4 border-red-500">
        <div className="text-5xl mb-4">🚫</div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Account Suspended</h1>
        <p className="text-gray-600 mb-6 text-sm leading-relaxed">
          Your account has been temporarily suspended by the group treasurer. 
          You will not be able to access your dashboard or make any transactions until your account is reactivated.
        </p>
        <p className="text-gray-500 text-xs mb-6">
          If you believe this is a mistake, please contact your Chama administrator directly.
        </p>
        <Link to="/login" className="btn btn-primary w-full">Return to Login</Link>
      </div>
    </div>
  );
}