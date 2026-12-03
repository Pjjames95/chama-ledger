export default function StatusBadge({ status }) {
  const styles = {
    // Payment / General Statuses
    confirmed: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    success: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    completed: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    paid: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    pending: "bg-warning-50 text-yellow-800 ring-1 ring-inset ring-yellow-600/20",
    requested: "bg-warning-50 text-yellow-800 ring-1 ring-inset ring-yellow-600/20",
    approved: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-700/10",
    disbursed: "bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-700/10",
    repaying: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-700/10",
    failed: "bg-danger-50 text-red-700 ring-1 ring-inset ring-red-600/10",
    rejected: "bg-danger-50 text-red-700 ring-1 ring-inset ring-red-600/10",
    reversed: "bg-gray-100 text-gray-600 ring-1 ring-inset ring-gray-500/10",
    defaulted: "bg-danger-50 text-red-700 ring-1 ring-inset ring-red-600/10",
    open: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-700/20",
    closed: "bg-gray-100 text-gray-600 ring-1 ring-inset ring-gray-500/10",
    submitted: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-700/10",
    under_review: "bg-yellow-50 text-yellow-800 ring-1 ring-inset ring-yellow-600/20",
    resolved: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    closed: "bg-gray-100 text-gray-600 ring-1 ring-inset ring-gray-500/10",
    
    // Attendance Statuses
    present: "bg-success-50 text-green-700 ring-1 ring-inset ring-green-600/20",
    absent: "bg-danger-50 text-red-700 ring-1 ring-inset ring-red-600/10",
    excused: "bg-yellow-50 text-yellow-700 ring-1 ring-inset ring-yellow-600/20",
  };

  const currentStyle = styles[status?.toLowerCase()] || "bg-gray-100 text-gray-800 ring-1 ring-inset ring-gray-500/10";

  return (
    <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium capitalize ${currentStyle}`}>
      {status}
    </span>
  );
}