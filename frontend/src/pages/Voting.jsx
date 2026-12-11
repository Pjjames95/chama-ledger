import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { useToast } from "../ToastContext";

export default function Voting() {
  const [votes, setVotes] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  
  // Create Form State
  const [form, setForm] = useState({ title: "", description: "", deadline: "", options: ["", ""] });
  
  const { showToast } = useToast();

  const fetchVotes = () => {
    api.get("/votes/").then(r => {
      setVotes(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    api.get("/group/").then(r => setRole(r.data.my_role));
    fetchVotes();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post("/votes/", form);
      showToast("Proposal created.", "success");
      setShowForm(false);
      setForm({ title: "", description: "", deadline: "", options: ["", ""] });
      fetchVotes();
    } catch (err) {
      showToast(err.response?.data?.detail || "Failed to create vote.", "error");
    }
  };

  const handleCastVote = async (voteId, optionId) => {
    try {
      await api.post(`/votes/${voteId}/cast/`, { option_id: optionId });
      showToast("Vote cast successfully.", "success");
      fetchVotes();
    } catch (err) {
      showToast(err.response?.data?.detail || "Failed to cast vote.", "error");
    }
  };

  const handleCloseVote = async (voteId) => {
    if(!window.confirm("Are you sure you want to close this vote?")) return;
    try {
      await api.post(`/votes/${voteId}/close/`);
      showToast("Vote closed.", "success");
      fetchVotes();
    } catch (err) {
      showToast("Failed to close vote.", "error");
    }
  };

  const handleOptionChange = (index, value) => {
    const newOptions = [...form.options];
    newOptions[index] = value;
    setForm({ ...form, options: newOptions });
  };

  if (loading) return <Layout><p>Loading votes...</p></Layout>;

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Digital Voting & Decisions</h1>
          <p className="text-gray-500 mt-1">Vote on group proposals and policies.</p>
        </div>
        {role === "admin" && (
          <button onClick={() => setShowForm(true)} className="btn btn-primary">+ Create Proposal</button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {votes.map(vote => {
          const isExpired = new Date(vote.deadline) < new Date();
          const isClosed = vote.status === "closed" || isExpired;

          return (
            <div key={vote.id} className={`card border ${isClosed ? "bg-gray-50 opacity-80" : "border-brand-200 shadow-md"}`}>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{vote.title}</h3>
                  <p className="text-sm text-gray-500 mt-1 whitespace-pre-wrap">{vote.description}</p>
                </div>
                <StatusBadge status={isClosed ? "closed" : "open"} />
              </div>

              <div className="mb-4 text-sm text-gray-600 flex items-center gap-4">
                <span>Deadline: <strong>{new Date(vote.deadline).toLocaleString()}</strong></span>
                <span>Total Votes: <strong>{vote.total_votes}</strong></span>
              </div>

              <div className="space-y-3 mb-6">
                {vote.options.map(opt => {
                  const percent = vote.total_votes === 0 ? 0 : Math.round((opt.vote_count / vote.total_votes) * 100);
                  const isMyVote = vote.my_vote_id === opt.id;

                  return (
                    <div key={opt.id} className="relative">
                      <div className={`relative flex items-center justify-between p-3 rounded-lg border transition-all ${
                        isMyVote ? "border-brand-500 bg-brand-50" : "border-gray-200 bg-white"
                      }`}>
                        <span className="font-medium text-gray-800 flex items-center gap-2">
                          {opt.text}
                          {isMyVote && <span className="text-brand-600 text-xs bg-brand-100 px-2 py-0.5 rounded-full">Your Vote</span>}
                        </span>
                        <span className="font-bold text-gray-900">{percent}%</span>
                      </div>
                      {/* Progress Bar Background */}
                      <div 
                        className="absolute top-0 left-0 h-full bg-brand-100 rounded-lg -z-10 transition-all duration-500" 
                        style={{ width: `${percent}%` }}
                      ></div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-gray-100">
                {!isClosed && !vote.has_voted && (
                  <div className="w-full">
                    <p className="text-xs text-gray-500 mb-2">Cast your vote:</p>
                    <div className="flex flex-wrap gap-2">
                      {vote.options.map(opt => (
                        <button 
                          key={opt.id} 
                          onClick={() => handleCastVote(vote.id, opt.id)}
                          className="btn btn-secondary py-1 px-3 text-sm hover:bg-brand-50 hover:text-brand-700 hover:border-brand-300"
                        >
                          {opt.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {!isClosed && vote.has_voted && (
                  <p className="text-sm text-green-600 font-medium">✓ You have voted on this proposal.</p>
                )}
                {isClosed && (
                  <p className="text-sm text-gray-500 font-medium">Voting has closed.</p>
                )}
                
                {role === "admin" && !isClosed && (
                  <button onClick={() => handleCloseVote(vote.id)} className="text-sm text-red-600 font-medium hover:underline">Close Vote Early</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Vote Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="card max-w-lg w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Create Proposal</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="form-label">Title</label>
                <input required className="input-field" placeholder="e.g., Purchase of Water Tank" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Description</label>
                <textarea required rows="3" className="input-field" value={form.description} onChange={e => setForm({...form, description: e.target.value})}></textarea>
              </div>
              <div>
                <label className="form-label">Deadline</label>
                <input type="datetime-local" required className="input-field" value={form.deadline} onChange={e => setForm({...form, deadline: e.target.value})} />
              </div>
              <div>
                <label className="form-label mb-2">Voting Options</label>
                {form.options.map((opt, index) => (
                  <input 
                    key={index} required className="input-field mb-2" 
                    placeholder={`Option ${index + 1}`} 
                    value={opt} 
                    onChange={(e) => handleOptionChange(index, e.target.value)} 
                  />
                ))}
                <button type="button" onClick={() => setForm({ ...form, options: [...form.options, ""] })} className="text-sm text-brand-600 font-medium">+ Add Option</button>
              </div>
              
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Publish Proposal</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}