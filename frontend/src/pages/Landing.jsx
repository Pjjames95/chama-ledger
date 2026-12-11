import { Link } from "react-router-dom";

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <nav className="flex justify-between items-center px-8 py-6 max-w-7xl mx-auto">
        <div className="flex items-center gap-2">
          <div className="h-10 w-10 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold text-2xl">C</div>
          <span className="text-2xl font-bold text-gray-900 tracking-tight">Chama Ledger</span>
        </div>
        <div className="flex gap-4">
          <Link to="/login" className="btn btn-secondary">Sign In</Link>
          <Link to="/register" className="btn btn-primary">Register</Link>
        </div>
      </nav>

      {/* Hero Section */}
      <header className="max-w-7xl mx-auto px-8 py-24 text-center">
        <h1 className="text-5xl md:text-6xl font-extrabold text-gray-900 tracking-tight leading-tight mb-6">
          Digitize your Chama. <br/>
          <span className="text-brand-600">Empower your community.</span>
        </h1>
        <p className="text-xl text-gray-500 max-w-2xl mx-auto mb-10">
          Stop using exercise books. Chama Ledger provides transparent contributions, automated micro-lending, and real-time financial insights for Kenyan savings groups.
        </p>
        <div className="flex justify-center gap-4">
          <Link to="/login" className="btn btn-primary text-lg px-8 py-3">Get Started Today</Link>
        </div>
      </header>

      {/* Features Grid */}
      <section className="bg-gray-50 py-24">
        <div className="max-w-7xl mx-auto px-8">
          <h2 className="text-3xl font-bold text-center mb-16">Everything your group needs</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="card text-center">
              <div className="text-4xl mb-4">💰</div>
              <h3 className="text-xl font-bold mb-2">M-Pesa Integration</h3>
              <p className="text-gray-500">Members pay directly from their phones via STK Push. No more manual M-Pesa code tracking.</p>
            </div>
            <div className="card text-center">
              <div className="text-4xl mb-4">🏦</div>
              <h3 className="text-xl font-bold mb-2">Micro-Lending</h3>
              <p className="text-gray-500">Request loans, get guarantors, and track repayments with automated penalty calculations.</p>
            </div>
            <div className="card text-center">
              <div className="text-4xl mb-4">📊</div>
              <h3 className="text-xl font-bold mb-2">Financial Health</h3>
              <p className="text-gray-500">Real-time dashboards showing compliance, loan recovery rates, and investment ROI.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="text-center py-12 text-gray-500 text-sm">
        © 2026 Chama Ledger. Built for Kenyan Savings Groups.
      </footer>
    </div>
  );
}