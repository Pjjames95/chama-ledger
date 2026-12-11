import { useEffect, useState } from "react";
import api from "../api";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import { useToast } from "../ToastContext";

export default function Meetings() {
  const [meetings, setMeetings] = useState([]);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", date: "", venue: "", agenda: "" });
  const [editingMeeting, setEditingMeeting] = useState(null);
  
  const { showToast } = useToast();

  const fetchMeetings = () => {
    api.get("/meetings/").then(r => {
      setMeetings(r.data);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => {
    api.get("/group/").then(r => setRole(r.data.my_role));
    fetchMeetings();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post("/meetings/", form);
      showToast("Meeting scheduled.", "success");
      setShowForm(false);
      setForm({ title: "", date: "", venue: "", agenda: "" });
      fetchMeetings();
    } catch (err) {
      showToast("Failed to schedule meeting.", "error");
    }
  };

  const handleAttendanceUpdate = async (attendanceId, status, meeting) => {
    try {
      await api.patch(`/meetings/${meeting.id}/attendance/`, {
        updates: [{ id: attendanceId, status }]
      });
      fetchMeetings();
      showToast(`Attendance updated.`, "success");
    } catch (err) {
      showToast("Failed to update attendance.", "error");
    }
  };

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Meetings & Attendance</h1>
          <p className="text-gray-500 mt-1">Schedule meetings and track attendance.</p>
        </div>
        {role === "admin" && (
          <button onClick={() => setShowForm(true)} className="btn btn-primary">+ Schedule Meeting</button>
        )}
      </div>

      {loading ? (
        <p>Loading...</p>
      ) : (
        <div className="space-y-6">
          {meetings.map(meeting => (
            <div key={meeting.id} className="card">
              <div className="flex justify-between items-start mb-4 border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{meeting.title}</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    {new Date(meeting.date).toLocaleString()} · {meeting.venue || "No venue set"}
                  </p>
                </div>
                <button 
                  onClick={() => setEditingMeeting(meeting)}
                  className="text-sm text-brand-600 hover:text-brand-800 font-medium"
                >
                  {role === "admin" ? "Manage Attendance" : "View Details"}
                </button>
              </div>
              
              {meeting.agenda && (
                <div className="mb-4">
                  <p className="text-xs font-bold text-gray-500 uppercase mb-1">Agenda</p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{meeting.agenda}</p>
                </div>
              )}

              <div>
                <p className="text-xs font-bold text-gray-500 uppercase mb-2">Attendance</p>
                <div className="table-wrapper">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th className="table-th">Member</th>
                        <th className="table-th">Status</th>
                        {role === "admin" && <th className="table-th">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {meeting.attendances.map(att => (
                        <tr key={att.id}>
                          <td className="table-td font-medium">{att.member_name}</td>
                          <td className="table-td"><StatusBadge status={att.status} /></td>
                          {role === "admin" && (
                            <td className="table-td space-x-2">
                              <button onClick={() => handleAttendanceUpdate(att.id, "present", meeting)} className="text-xs text-green-600 font-medium hover:underline">Present</button>
                              <button onClick={() => handleAttendanceUpdate(att.id, "absent", meeting)} className="text-xs text-red-600 font-medium hover:underline">Absent</button>
                              <button onClick={() => handleAttendanceUpdate(att.id, "excused", meeting)} className="text-xs text-yellow-600 font-medium hover:underline">Excused</button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ))}
          {meetings.length === 0 && (
            <div className="text-center py-12 card bg-gray-50 border-dashed">
              <p className="text-gray-500">No meetings scheduled yet.</p>
            </div>
          )}
        </div>
      )}

      {/* Schedule Meeting Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="card max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-4">Schedule New Meeting</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="form-label">Meeting Title</label>
                <input required className="input-field" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Date & Time</label>
                <input type="datetime-local" required className="input-field" value={form.date} onChange={e => setForm({...form, date: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Venue</label>
                <input className="input-field" value={form.venue} onChange={e => setForm({...form, venue: e.target.value})} />
              </div>
              <div>
                <label className="form-label">Agenda</label>
                <textarea rows="3" className="input-field" value={form.agenda} onChange={e => setForm({...form, agenda: e.target.value})}></textarea>
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" className="btn btn-primary">Schedule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}