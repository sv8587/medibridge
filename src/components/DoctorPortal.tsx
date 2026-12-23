import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FileText,
  History,
  Home,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell, type NavItem } from './AppShell.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface DoctorData {
  patients: Array<{
    id: number;
    fullName: string;
    email: string;
    phone: string;
    age: number | null;
    village: string;
    conditions: string;
    allergies: string;
    activeMedsCount: number;
    schedules: Array<{ id: number; medicineName: string; strength: string; dosage: string; timeSlot: string }>;
    adherencePercent: number;
    takenCount: number;
    missedCount: number;
    missedSlots: Record<string, number>;
    openReportsCount: number;
  }>;
  escalations: Array<{
    id: number;
    patientName: string;
    urgency: string;
    reason: string;
    redFlagKeywords: string;
    status: string;
    resolutionNotes: string;
    report: { symptomTitle: string; description: string; medicationName: string } | null;
  }>;
  reports: Array<{
    id: number;
    patientName: string;
    symptomTitle: string;
    description: string;
    severity: string;
    isRedFlag: boolean;
    status: string;
    doctorResponse: string;
  }>;
  notes: Array<{
    id: number;
    patientId: number;
    patientName: string;
    noteType: string;
    sourceTag: string;
    title: string;
    content: string;
    followUpDate: string;
  }>;
}

export function DoctorPortal() {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [data, setData] = useState<DoctorData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [responseMap, setResponseMap] = useState<Record<number, string>>({});

  // Clinical note form
  const [notePatientId, setNotePatientId] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteType, setNoteType] = useState<'clinical' | 'follow_up' | 'adherence_review'>('clinical');
  const [noteSource, setNoteSource] = useState<'verified_clinical' | 'patient_reported' | 'ai_summary'>('verified_clinical');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/doctor/dashboard');
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if (json.patients?.[0] && !notePatientId) {
          setNotePatientId(String(json.patients[0].id));
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, notePatientId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleEscalationRespond = async (id: number, status: 'acknowledged' | 'resolved') => {
    const response = (responseMap[id] || '').trim() || (status === 'acknowledged' ? 'Reviewed and contacting patient today.' : 'Assessed clinically and follow-up plan recorded.');
    const res = await apiFetch(`/api/doctor/escalations/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ status, response }),
    });
    if (res.ok) {
      setToast(`Escalation marked ${status}. Patient notified.`);
      setTimeout(() => setToast(null), 4000);
      await load();
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/doctor/notes', {
      method: 'POST',
      body: JSON.stringify({
        patientId: parseInt(notePatientId, 10),
        noteType,
        sourceTag: noteSource,
        title: noteTitle,
        content: noteContent,
      }),
    });
    if (res.ok) {
      setNoteTitle('');
      setNoteContent('');
      setToast('Clinical note saved.');
      setTimeout(() => setToast(null), 4000);
      await load();
    }
  };

  const openEscalations = data?.escalations.filter((e) => e.status !== 'resolved') || [];

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'patients', label: 'Patients', icon: Users },
    { id: 'history', label: 'Medication History', icon: History },
    { id: 'adherence', label: 'Adherence Reports', icon: Activity },
    { id: 'escalations', label: 'Symptom Escalations', icon: AlertTriangle, badge: openEscalations.length },
    { id: 'notes', label: 'Clinical Notes', icon: FileText },
  ];

  const adherenceChart = (data?.patients || []).map((p) => ({
    name: p.fullName.split(' ')[0],
    adherence: p.adherencePercent,
    missed: p.missedCount,
  }));

  return (
    <AppShell
      roleLabel="Doctor Portal"
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      title="Clinical Continuity & Escalations"
      subtitle="Distinguishes patient-reported notes, AI summaries, and verified clinical records"
    >
      {toast && (
        <div className="mb-5 px-4 py-3 rounded-xl bg-[#E5F1E8] border border-[#123D35]/30 text-[#123D35] text-sm font-medium">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="h-36 rounded-xl bg-white border border-[#DCE6DF] animate-pulse" />
      ) : (
        <>
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Assigned Patients</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{data?.patients.length ?? 0}</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Open Escalations</p>
                  <p className="text-3xl font-bold text-red-700 tabular-nums mt-1">{openEscalations.length}</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Side-Effect Reports</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{data?.reports.length ?? 0}</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Clinical Notes</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{data?.notes.length ?? 0}</p>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h2 className="text-lg font-bold text-[#123D35] mb-3">Urgent Symptom Escalations</h2>
                  {openEscalations.length === 0 ? (
                    <p className="text-sm text-[#24332D]/60">No open escalations.</p>
                  ) : (
                    <div className="space-y-3">
                      {openEscalations.map((e) => (
                        <div key={e.id} className="p-4 rounded-xl bg-red-50/70 border border-red-200 space-y-2">
                          <div className="flex justify-between text-xs font-bold text-red-800 uppercase">
                            <span>{e.urgency}</span>
                            <span>{e.status}</span>
                          </div>
                          <p className="font-bold text-[#123D35]">{e.patientName}</p>
                          <p className="text-sm text-[#24332D]/85">{e.reason}</p>
                          <button
                            type="button"
                            onClick={() => setTab('escalations')}
                            className="text-xs font-semibold text-[#123D35] underline"
                          >
                            Review & Respond
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h2 className="text-lg font-bold text-[#123D35] mb-3">Adherence Overview (%)</h2>
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={adherenceChart}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="adherence" fill="#123D35" radius={[4, 4, 0, 0]} name="Adherence %" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'patients' && (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(data?.patients || []).map((p) => (
                <div key={p.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-5 space-y-2">
                  <h3 className="font-bold text-lg text-[#123D35]">{p.fullName}</h3>
                  <p className="text-xs text-[#24332D]/70">{p.age ? `${p.age} yrs · ` : ''}{p.village} · {p.phone}</p>
                  <p className="text-xs text-[#24332D]/85"><strong>Conditions:</strong> {p.conditions || 'None listed'}</p>
                  <p className="text-xs text-[#24332D]/85"><strong>Allergies:</strong> {p.allergies || 'None reported'}</p>
                  <div className="pt-2 border-t border-[#EEF2EF] flex justify-between text-xs font-semibold tabular-nums">
                    <span className="text-[#123D35]">{p.adherencePercent}% adherence</span>
                    <span className="text-[#24332D]/70">{p.activeMedsCount} active slots</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-4">
              {(data?.patients || []).map((p) => (
                <div key={p.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-5">
                  <h3 className="font-bold text-[#123D35] mb-3">{p.fullName} — Verified Active Schedule</h3>
                  {p.schedules.length === 0 ? (
                    <p className="text-xs text-[#24332D]/60">No pharmacist-approved schedule yet.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
                      {p.schedules.map((sc) => (
                        <div key={sc.id} className="p-3 rounded-lg bg-[#F6F8F6]">
                          <p className="font-semibold text-[#123D35]">{sc.medicineName} {sc.strength}</p>
                          <p className="text-xs text-[#24332D]/70 capitalize">{sc.timeSlot} · {sc.dosage}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'adherence' && (
            <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
                  <tr>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3 text-right">Adherence</th>
                    <th className="px-4 py-3 text-right">Taken</th>
                    <th className="px-4 py-3 text-right">Missed</th>
                    <th className="px-4 py-3">Missed-Dose Pattern</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EF]">
                  {(data?.patients || []).map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-semibold text-[#123D35]">{p.fullName}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.adherencePercent}%</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.takenCount}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-red-700">{p.missedCount}</td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        M:{p.missedSlots['morning'] ?? 0} · A:{p.missedSlots['afternoon'] ?? 0} · N:{p.missedSlots['night'] ?? 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'escalations' && (
            <div className="space-y-4">
              {(data?.escalations || []).map((e) => (
                <div key={e.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-3">
                  <div className="flex flex-wrap justify-between gap-2 text-xs">
                    <span className="font-bold text-red-800 uppercase">{e.urgency} · {e.status}</span>
                    {e.redFlagKeywords && <span className="text-[#24332D]/70">Keywords: {e.redFlagKeywords}</span>}
                  </div>
                  <h3 className="text-lg font-bold text-[#123D35]">{e.patientName} — {e.report?.symptomTitle || 'Symptom Alert'}</h3>
                  <p className="text-sm text-[#24332D]/85"><strong>Patient Reported:</strong> {e.report?.description || e.reason}</p>
                  <p className="text-xs text-[#24332D]/75 bg-[#F5E6C8]/45 p-2.5 rounded-lg"><strong>AI Intake Reason:</strong> {e.reason}</p>
                  <textarea
                    rows={2}
                    value={responseMap[e.id] ?? e.resolutionNotes ?? ''}
                    onChange={(ev) => setResponseMap({ ...responseMap, [e.id]: ev.target.value })}
                    placeholder="Enter doctor follow-up recommendation..."
                    className="w-full px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleEscalationRespond(e.id, 'acknowledged')}
                      className="px-4 py-2 rounded-lg border border-[#123D35] text-[#123D35] text-xs font-semibold"
                    >
                      Acknowledge
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEscalationRespond(e.id, 'resolved')}
                      className="px-4 py-2 rounded-lg bg-[#123D35] text-white text-xs font-semibold"
                    >
                      Resolve & Notify Patient
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'notes' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form onSubmit={handleAddNote} className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4 h-fit">
                <h2 className="text-lg font-bold text-[#123D35]">Add Clinical / Follow-Up Note</h2>
                <select value={notePatientId} onChange={(e) => setNotePatientId(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border border-[#C8DCCD] text-sm bg-white">
                  {(data?.patients || []).map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select value={noteType} onChange={(e) => setNoteType(e.target.value as typeof noteType)} className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-xs bg-white">
                    <option value="clinical">Clinical</option>
                    <option value="follow_up">Follow-up</option>
                    <option value="adherence_review">Adherence Review</option>
                  </select>
                  <select value={noteSource} onChange={(e) => setNoteSource(e.target.value as typeof noteSource)} className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-xs bg-white">
                    <option value="verified_clinical">Verified Clinical</option>
                    <option value="patient_reported">Patient Reported</option>
                    <option value="ai_summary">AI Summary</option>
                  </select>
                </div>
                <input required value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Note title" className="w-full px-3 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                <textarea required rows={4} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="Findings and follow-up recommendations..." className="w-full px-3 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                <button type="submit" className="w-full py-2.5 rounded-lg bg-[#123D35] text-white text-sm font-semibold">Save Note</button>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {(data?.notes || []).map((n) => (
                  <div key={n.id} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5 space-y-1.5">
                    <div className="flex justify-between text-xs text-[#24332D]/70">
                      <span className="font-semibold text-[#123D35]">{n.patientName} · {n.noteType.replace('_', ' ')}</span>
                      <span className="font-mono">{n.sourceTag.replace('_', ' ')}</span>
                    </div>
                    <h3 className="font-bold text-[#123D35]">{n.title}</h3>
                    <p className="text-sm text-[#24332D]/85">{n.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
