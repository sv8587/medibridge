import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Calendar,
  Home,
  Phone,
  RefreshCw,
  Users,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import type { DispensingStation, MedicationScheduleItem } from '../lib/types.ts';

interface LinkedPatientEntry {
  link: {
    id: number;
    relationship: string;
    canViewSchedule: boolean;
    canViewAdherence: boolean;
    canReceiveMissedDoseAlerts: boolean;
    canViewRefills: boolean;
  };
  patientName: string;
  patientPhone: string;
  village: string;
  station: DispensingStation | null;
  schedules: MedicationScheduleItem[];
  adherence: {
    percent: number;
    takenCount: number;
    missedCount: number;
    recentLogs: Array<{ id: number; logDate: string; timeSlot: string; medicineName: string; status: string }>;
  } | null;
  refills: Array<{ id: number; medicineSummary: string; estimatedRunOutDate: string; status: string }>;
}

export function CaregiverPortal() {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [patients, setPatients] = useState<LinkedPatientEntry[]>([]);
  const [alerts, setAlerts] = useState<Array<{ id: number; title: string; message: string; category: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/caregiver/dashboard');
      if (res.ok) {
        const json = await res.json();
        setPatients(json.patients || []);
        setAlerts(json.alerts || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'patients', label: 'Linked Patients', icon: Users, badge: patients.length },
    { id: 'schedule', label: 'Medication Schedule', icon: Calendar },
    { id: 'adherence', label: 'Adherence', icon: Activity },
    { id: 'alerts', label: 'Alerts', icon: Bell, badge: alerts.length },
    { id: 'refills', label: 'Refills', icon: RefreshCw },
  ];

  return (
    <AppShell
      roleLabel="Caregiver / Family Portal"
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      title="Family Care Loop"
      subtitle="Consent-based visibility into your loved one's medication adherence, alerts, and refills"
    >
      {loading ? (
        <div className="h-36 rounded-xl bg-white border border-[#DCE6DF] animate-pulse" />
      ) : patients.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DCE6DF] p-8 text-center">
          <p className="font-bold text-[#123D35]">No linked patients with active consent</p>
          <p className="text-sm text-[#24332D]/70 mt-1">
            Ask the patient to add your email from their Family tab to authorize access.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {tab === 'dashboard' && (
            <>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {patients.map((p) => (
                  <div key={p.link.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-[#123D35]">{p.patientName}</h2>
                        <p className="text-xs text-[#24332D]/70">{p.link.relationship} · {p.village}</p>
                      </div>
                      {p.patientPhone && (
                        <a
                          href={`tel:${p.patientPhone}`}
                          className="p-2 rounded-lg bg-[#E5F1E8] text-[#123D35]"
                          title="Call patient"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                    {p.adherence ? (
                      <div className="pt-2 border-t border-[#EEF2EF]">
                        <p className="text-xs text-[#24332D]/65">Medication Adherence</p>
                        <p className="text-3xl font-bold text-[#123D35] tabular-nums">{p.adherence.percent}%</p>
                        <p className="text-xs text-[#24332D]/70 tabular-nums">
                          {p.adherence.takenCount} taken · {p.adherence.missedCount} missed
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-[#24332D]/60">Adherence view not enabled by patient consent.</p>
                    )}
                    {p.station && (
                      <p className="text-xs text-[#24332D]/75 pt-2 border-t border-[#EEF2EF]">
                        Station: <strong>{p.station.name}</strong> ({p.station.phone})
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                <h3 className="text-lg font-bold text-[#123D35] mb-3">Recent Missed-Dose & Care Alerts</h3>
                <div className="space-y-2.5">
                  {alerts.length === 0 ? (
                    <p className="text-sm text-[#24332D]/60">No alerts right now.</p>
                  ) : (
                    alerts.map((a) => (
                      <div key={a.id} className="p-3.5 rounded-xl bg-[#F5E6C8]/45 border border-[#D49A55]/30">
                        <p className="font-semibold text-sm text-[#123D35]">{a.title}</p>
                        <p className="text-xs text-[#24332D]/80 mt-0.5">{a.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'patients' && (
            <div className="grid md:grid-cols-2 gap-4">
              {patients.map((p) => (
                <div key={p.link.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-3">
                  <h3 className="text-lg font-bold text-[#123D35]">{p.patientName}</h3>
                  <p className="text-sm text-[#24332D]/75">{p.link.relationship} · {p.patientPhone}</p>
                  <p className="text-xs text-[#24332D]/70">
                    Authorized: {[
                      p.link.canViewSchedule && 'Schedule',
                      p.link.canViewAdherence && 'Adherence',
                      p.link.canReceiveMissedDoseAlerts && 'Missed-dose alerts',
                      p.link.canViewRefills && 'Refills',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'schedule' && (
            <div className="space-y-5">
              {patients.map((p) => (
                <div key={p.link.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h3 className="text-lg font-bold text-[#123D35] mb-3">{p.patientName}</h3>
                  {!p.link.canViewSchedule ? (
                    <p className="text-sm text-[#24332D]/60">Patient has not granted schedule access.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {p.schedules.map((sc) => (
                        <div key={sc.id} className="p-3.5 rounded-xl bg-[#F6F8F6]">
                          <p className="font-semibold text-[#123D35]">{sc.medicineName} {sc.strength}</p>
                          <p className="text-xs text-[#24332D]/75 mt-1 capitalize">{sc.timeSlot} ({sc.scheduledTime}) · {sc.dosage}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'adherence' && (
            <div className="space-y-5">
              {patients.map((p) => (
                <div key={p.link.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h3 className="text-lg font-bold text-[#123D35] mb-3">{p.patientName}</h3>
                  {!p.adherence ? (
                    <p className="text-sm text-[#24332D]/60">Patient has not enabled adherence sharing.</p>
                  ) : (
                    <div className="space-y-2">
                      {p.adherence.recentLogs.map((l) => (
                        <div key={l.id} className="flex justify-between items-center text-sm py-2 border-b border-[#EEF2EF] last:border-0">
                          <div>
                            <p className="font-medium text-[#123D35]">{l.medicineName}</p>
                            <p className="text-xs text-[#24332D]/65 font-mono">{l.logDate} · {l.timeSlot}</p>
                          </div>
                          <span className={`text-xs font-semibold capitalize ${l.status === 'missed' ? 'text-red-700' : 'text-[#123D35]'}`}>
                            {l.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'alerts' && (
            <div className="space-y-3">
              {alerts.map((a) => (
                <div key={a.id} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="font-bold text-[#123D35]">{a.title}</p>
                  <p className="text-sm text-[#24332D]/80 mt-1">{a.message}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'refills' && (
            <div className="space-y-4">
              {patients.map((p) => (
                <div key={p.link.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h3 className="text-lg font-bold text-[#123D35] mb-3">{p.patientName}</h3>
                  {!p.link.canViewRefills ? (
                    <p className="text-sm text-[#24332D]/60">Refill sharing is disabled by patient consent.</p>
                  ) : (
                    <div className="space-y-2">
                      {p.refills.map((rf) => (
                        <div key={rf.id} className="flex justify-between items-center p-3 rounded-lg bg-[#F6F8F6] text-sm">
                          <span>{rf.medicineSummary}</span>
                          <span className="font-mono text-xs tabular-nums">Due {rf.estimatedRunOutDate} · {rf.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
