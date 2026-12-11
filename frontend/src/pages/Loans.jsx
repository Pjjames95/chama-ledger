import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { useToast } from "../ToastContext";
import { useAuth } from "../AuthContext";
import { formatKES, toMinorUnits } from "../utils";

export default function Loans() {
  const [loans, setLoans] = useState([]);
  const [role, setRole] = useState(null);
  const [eligibility, setEligibility] = useState(null);
  const [members, setMembers] = useState([]);
  const [guarantees, setGuarantees] = useState([]);
  const [guaranteesLoading, setGuaranteesLoading] = useState(true);

  const [form, setForm] = useState({ principal_minor: "", purpose: "", term_periods: 3 });
  const [selectedGuarantors, setSelectedGuarantors] = useState([]);
  const [guarantorDropdownOpen, setGuarantorDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const load = () => {
    api.get("/loans/").then((r) => setLoans(r.data));
    api.get("/loans/guarantees/")
      .then((r) => {
        console.log("Guarantee requests:", r.data);
        setGuarantees(Array.isArray(r.data) ? r.data : []);
      })
      .catch(() => setGuarantees([]))
      .finally(() => setGuaranteesLoading(false));
  };

  useEffect(() => {
    api.get("/group/").then((r) => setRole(r.data.my_role));
    api.get("/group/members/").then((r) => setMembers(r.data));
    api.get("/loans/eligibility/").then((r) => setEligibility(r.data)).catch(() => {});
    load();
  }, []);

  const request = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/loans/", {
        ...form,
        principal_minor: toMinorUnits(form.principal_minor),
        guarantor_emails: selectedGuarantors,
      });
      setForm({ principal_minor: "", purpose: "", term_periods: 3 });
      setSelectedGuarantors([]);
      showToast("Loan requested successfully.", "success");
      load();
    } catch (err) {
      showToast(JSON.stringify(err.response?.data || err.message), "error");
    } finally {
      setLoading(false);
    }
  };

  const handleGuaranteeAction = async (id, action) => {
    try {
      await api.post("/loans/guarantees/", { guarantee_id: id, action });
      showToast(`Guarantee ${action}d successfully.`, "success");
      load();
    } catch (err) {
      showToast("Failed to update guarantee.", "error");
    }
  };

  const act = async (id, action) => {
    try {
      await api.post(`/loans/${id}/${action}/`, {});
      showToast(`Loan ${action}ed successfully.`, "success");
      load();
    } catch (err) {
      showToast(JSON.stringify(err.response?.data || err.message), "error");
    }
  };

  const toggleGuarantor = (email) => {
    setSelectedGuarantors((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  };

  return (
    <Layout>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Loans</h1>
          <p className="text-muted mt-1 text-sm">Manage group micro-lending and repayments.</p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* GUARANTEE REQUESTS — visible to any member who has been picked as guarantor */}
      {/* ============================================================ */}
      {!guaranteesLoading && guarantees.length > 0 && (
        <div className="panel mb-8 border-l-4 border-gold-500 bg-gold-50">
          <div className="p-5">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-2xl">🤝</span>
              <h2 className="font-serif text-lg font-semibold text-gold-800">
                Guarantee Requests
              </h2>
              <span className="pill bg-gold-500 text-white ring-gold-600 ml-auto">
                {guarantees.length} pending
              </span>
            </div>
            <p className="text-sm text-gold-700 mb-4">
              These members have requested loans and named you as their guarantor. 
              Please review and respond.
            </p>
            <div className="space-y-3">
              {guarantees.map((g) => (
                <div
                  key={g.id}
                  className="bg-surface p-4 rounded-xl ring-1 ring-gold-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-3"
                >
                  <div className="flex-1">
                    <p className="font-semibold text-ink">{g.borrower_name}</p>
                    <p className="text-xs text-muted mt-0.5">
                      Loan amount:{" "}
                      <span className="figure font-semibold">{formatKES(g.loan_amount)}</span>
                      {" · "}
                      You guarantee:{" "}
                      <span className="figure font-semibold text-danger-700">
                        {formatKES(g.amount_guaranteed)}
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto">
                    <button
                      onClick={() => handleGuaranteeAction(g.id, "approve")}
                      className="btn btn-primary btn-sm flex-1 md:flex-none"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleGuaranteeAction(g.id, "reject")}
                      className="btn btn-danger btn-sm flex-1 md:flex-none"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* LOAN REQUEST FORM */}
      {/* ============================================================ */}
      {role === "member" && (
        <div className="panel mb-8 bg-brand-50/40 ring-brand-100">
          <div className="p-5 sm:p-6">
            <h2 className="font-serif text-lg font-semibold text-brand-900 mb-1">Request a Loan</h2>
            {eligibility && (
              <p className="text-sm text-muted mb-4">
                Your savings:{" "}
                <span className="figure font-semibold text-ink">
                  {formatKES(eligibility.savings_minor)}
                </span>
                {" · "}
                Max loan:{" "}
                <span className="figure font-semibold text-ink">
                  {formatKES(eligibility.max_borrowable_minor)}
                </span>
              </p>
            )}

            <form onSubmit={request} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="label">Amount (KES)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    className="input figure"
                    value={form.principal_minor}
                    onChange={(e) => setForm({ ...form, principal_minor: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="label">Term (Periods)</label>
                  <input
                    type="number"
                    className="input"
                    value={form.term_periods}
                    onChange={(e) => setForm({ ...form, term_periods: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="label">Purpose (Optional)</label>
                  <input
                    placeholder="e.g. Business stock"
                    className="input"
                    value={form.purpose}
                    onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  />
                </div>
              </div>

              {/* Guarantor dropdown */}
              <div className="relative">
                <label className="label">Select Guarantors (min 1)</label>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setGuarantorDropdownOpen(!guarantorDropdownOpen)}
                    className="input flex items-center justify-between text-left min-h-[44px] py-2"
                  >
                    {selectedGuarantors.length === 0 ? (
                      <span className="text-muted">Select members...</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedGuarantors.map((email) => {
                          const member = members.find((m) => m.user_email === email);
                          return (
                            <span
                              key={email}
                              className="pill bg-brand-100 text-brand-800 ring-brand-200 text-xs"
                            >
                              {member?.user_full_name || email}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleGuarantor(email);
                                }}
                                className="ml-1 hover:text-brand-900"
                              >
                                ✕
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <svg
                      className={`size-4 text-muted transition-transform ${
                        guarantorDropdownOpen ? "rotate-180" : ""
                      }`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="m6 9 6 6 6-6"
                      />
                    </svg>
                  </button>

                  {guarantorDropdownOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() => setGuarantorDropdownOpen(false)}
                      />
                      <div className="absolute z-20 mt-1 w-full max-h-60 overflow-auto rounded-xl bg-surface shadow-pop ring-1 ring-rule">
                        <div className="p-2">
                          {members
                            .filter((m) => m.user_email !== user.email)
                            .map((m) => {
                              const isSelected = selectedGuarantors.includes(m.user_email);
                              return (
                                <label
                                  key={m.id}
                                  className={`flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                                    isSelected ? "bg-brand-50" : "hover:bg-paper"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleGuarantor(m.user_email)}
                                    className="rounded border-rule-strong text-brand-600 focus:ring-brand-500"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium truncate">
                                      {m.user_full_name}
                                    </p>
                                    <p className="text-xs text-muted truncate">
                                      {m.user_email}
                                    </p>
                                  </div>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <p className="text-xs text-muted mt-1.5">
                  Select at least one member to guarantee this loan.
                </p>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={loading || selectedGuarantors.length === 0}
                  className="btn btn-primary"
                >
                  {loading ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* LOANS LIST */}
      {/* ============================================================ */}
      <div className="space-y-6">
        {loans.map((l) => {
          const totalPayable = l.installments.reduce(
            (sum, i) => sum + i.principal_due_minor + i.interest_due_minor,
            0
          );
          const totalPaid = l.installments.reduce(
            (sum, i) => sum + i.principal_paid_minor + i.interest_paid_minor,
            0
          );
          const balance = totalPayable - totalPaid;
          const progressPercent =
            totalPayable === 0 ? 0 : Math.round((totalPaid / totalPayable) * 100);

          return (
            <div key={l.id} className="panel overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-rule flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-surface">
                <div>
                  <h3 className="font-serif text-lg font-semibold">Loan #{l.id}</h3>
                  <p className="text-sm text-muted mt-0.5">
                    {l.member_full_name} · {l.term_periods} periods · {l.interest_rate}%{" "}
                    {l.interest_type}
                  </p>
                </div>
                <StatusBadge status={l.status} />
              </div>

              {l.installments.length > 0 && (
                <div className="p-5 sm:p-6">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-6">
                    <div>
                      <p className="text-xs text-muted uppercase tracking-wide mb-1">Principal</p>
                      <p className="figure font-semibold">{formatKES(l.principal_minor)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted uppercase tracking-wide mb-1">Total Payable</p>
                      <p className="figure font-semibold">{formatKES(totalPayable)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted uppercase tracking-wide mb-1">Amount Paid</p>
                      <p className="figure font-semibold text-brand-700">{formatKES(totalPaid)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted uppercase tracking-wide mb-1">Remaining</p>
                      <p className="figure font-semibold text-danger-700">{formatKES(balance)}</p>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-medium text-ink">Repayment Progress</span>
                      <span className="figure font-semibold text-brand-700">
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="w-full bg-rule rounded-full h-2.5">
                      <div
                        className={`h-2.5 rounded-full transition-all duration-500 ${
                          progressPercent === 100 ? "bg-brand-500" : "bg-brand-600"
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {l.guarantors && l.guarantors.length > 0 && (
                <div className="px-5 sm:px-6 py-4 bg-paper/60 border-t border-rule">
                  <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
                    Guarantors
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {l.guarantors.map((g) => (
                      <span
                        key={g.id}
                        className={`pill ${
                          g.status === "approved"
                            ? "bg-brand-50 text-brand-800 ring-brand-200"
                            : g.status === "rejected"
                            ? "bg-danger-50 text-danger-700 ring-danger-100"
                            : "bg-gold-50 text-gold-800 ring-gold-100"
                        }`}
                      >
                        {g.member_name} · {formatKES(g.amount_guaranteed_minor)} · {g.status}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {role === "admin" && (
                <div className="px-5 sm:px-6 py-4 bg-paper/60 border-t border-rule flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                  <div className="flex gap-2">
                    {l.status === "requested" && (
                      <>
                        <button
                          onClick={() => act(l.id, "approve")}
                          className="btn btn-primary btn-sm"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => act(l.id, "reject")}
                          className="btn btn-danger btn-sm"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {l.status === "approved" && (
                      <button
                        onClick={() => act(l.id, "disburse")}
                        className="btn btn-primary btn-sm"
                      >
                        Disburse Funds
                      </button>
                    )}
                  </div>
                </div>
              )}

              {role === "member" &&
                (l.status === "disbursed" || l.status === "repaying") && (
                  <div className="px-5 sm:px-6 py-4 bg-brand-50 border-t border-brand-100 flex flex-col md:flex-row justify-between items-center gap-3">
                    <p className="text-sm font-medium text-brand-900">
                      Pay directly from your phone via M-Pesa.
                    </p>
                    <button
                      onClick={() => navigate("/pay")}
                      className="btn btn-primary w-full md:w-auto"
                    >
                      Pay via M-Pesa
                    </button>
                  </div>
                )}

              {l.installments.length > 0 && (
                <div className="p-5 sm:p-6 border-t border-rule bg-surface">
                  <h4 className="font-serif text-base font-semibold mb-3">
                    Repayment Schedule
                  </h4>
                  <div className="overflow-x-auto -mx-5 sm:-mx-6 px-5 sm:px-6">
                    <table className="dt">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Due Date</th>
                          <th className="text-right">Principal</th>
                          <th className="text-right">Interest</th>
                          <th className="text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {l.installments.map((i) => {
                          const isPaid =
                            i.principal_paid_minor >= i.principal_due_minor &&
                            i.interest_paid_minor >= i.interest_due_minor;
                          return (
                            <tr key={i.id}>
                              <td className="figure">{i.sequence}</td>
                              <td>{i.due_date}</td>
                              <td className="text-right figure">
                                {formatKES(i.principal_due_minor)}
                              </td>
                              <td className="text-right figure">
                                {formatKES(i.interest_due_minor)}
                              </td>
                              <td className="text-right">
                                <StatusBadge status={isPaid ? "paid" : "pending"} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {loans.length === 0 && (
          <div className="panel p-12 text-center">
            <p className="text-muted text-sm">No loans have been requested yet.</p>
          </div>
        )}
      </div>
    </Layout>
  );
}