import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  FileText,
  Home,
  Settings,
  Stethoscope,
  UserCheck,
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
import { StationMap } from './StationMap.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import type { DispensingStation } from '../lib/types.ts';

interface AdminData {
  stats: Record<string, number>;
  users: Array<{
    id: number;
    email: string;
    role: string;
    fullName: string;
    phone: string;
    isDemo: boolean;
    isActive: boolean;
  }>;
  stations: DispensingStation[];
  prescriptions: Array<{ id: number; patientId: number; doctorName: string; status: string; prescriptionDate: string }>;
  auditLogs: Array<{ id: number; actorRole: string; action: string; entityType: string; summary: string; createdAt: string }>;
  adherenceBySlot: Array<{ slot: string; taken: number; missed: number }>;
}

export function AdminPortal() {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // New station form
  const [stCode, setStCode] = useState('');
  const [stName, setStName] = useState('');
  const [stVillage, setStVillage] = useState('');
  const [stAddress, setStAddress] = useState('');
  const [stPhone, setStPhone] = useState('+91 2692 250001');
  const [stLat, setStLat] = useState('22.515');
  const [stLng, setStLng] = useState('72.985');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/overview');
      if (res.ok) setData(await res.json());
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
    { id: 'overview', label: 'Overview', icon: Home },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'stations', label: 'Dispensing Stations', icon: Building2 },
    { id: 'doctors', label: 'Doctors', icon: Stethoscope },
    { id: 'pharmacists', label: 'Pharmacists', icon: UserCheck },
    { id: 'prescriptions', label: 'Prescriptions', icon: FileText },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/stations', {
      method: 'POST',
      body: JSON.stringify({
        code: stCode,
        name: stName,
        village: stVillage,
        district: 'Anand',
        address: stAddress,
        phone: stPhone,
        latitude: parseFloat(stLat),
        longitude: parseFloat(stLng),
        coverageRadiusKm: 10,
      }),
    });
    if (res.ok) {
      setStCode('');
      setStName('');
      setStVillage('');
      setStAddress('');
      setToast('New 10 km dispensing station added.');
      setTimeout(() => setToast(null), 4000);
      await load();
    }
  };

  const renderUserTable = (filterRole?: string) => {
    const rows = (data?.users || []).filter((u) => !filterRole || u.role === filterRole);
    return (
      <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EF]">
            {rows.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-semibold text-[#123D35]">{u.fullName}</td>
                <td className="px-4 py-3 text-xs font-mono">{u.email}</td>
                <td className="px-4 py-3 capitalize text-xs font-semibold">{u.role}</td>
                <td className="px-4 py-3 text-xs">{u.isActive ? 'Active' : 'Suspended'}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/users/${u.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isActive: !u.isActive }),
                      });
                      await load();
                    }}
                    className="px-3 py-1 rounded bg-[#E5F1E8] text-[#123D35] text-xs font-semibold"
                  >
                    {u.isActive ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <AppShell
      roleLabel="Platform Admin"
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      title="MediBridge Platform Administration"
      subtitle="Oversee 10 km dispensing stations, staff access, adherence analytics, and audit logs"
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
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Dispensing Stations</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{data?.stats['stationsCount'] ?? 0}</p>
                  <p className="text-xs text-[#24332D]/70 mt-1">10 km radius hubs</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Platform Adherence</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{data?.stats['adherencePercent'] ?? 0}%</p>
                  <p className="text-xs text-[#24332D]/70 mt-1">Across logged doses</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Pending Prescriptions</p>
                  <p className="text-3xl font-bold text-[#D49A55] tabular-nums mt-1">{data?.stats['prescriptionsPending'] ?? 0}</p>
                  <p className="text-xs text-[#24332D]/70 mt-1">{data?.stats['prescriptionsTotal'] ?? 0} total</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Open Escalations</p>
                  <p className="text-3xl font-bold text-red-700 tabular-nums mt-1">{data?.stats['openEscalations'] ?? 0}</p>
                  <p className="text-xs text-[#24332D]/70 mt-1">{data?.stats['refillsRequested'] ?? 0} refills due/req</p>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <StationMap stations={data?.stations || []} heightClass="h-[390px]" />
                </div>
                <div className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h2 className="text-lg font-bold text-[#123D35] mb-3">Adherence by Time Slot</h2>
                  <div className="h-[310px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data?.adherenceBySlot || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" />
                        <XAxis dataKey="slot" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="taken" fill="#123D35" radius={[4, 4, 0, 0]} name="Taken" />
                        <Bar dataKey="missed" fill="#C44536" radius={[4, 4, 0, 0]} name="Missed" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && renderUserTable()}
          {tab === 'doctors' && renderUserTable('doctor')}
          {tab === 'pharmacists' && renderUserTable('pharmacist')}

          {tab === 'stations' && (
            <div className="space-y-6">
              <StationMap stations={data?.stations || []} heightClass="h-[400px]" />
              <form onSubmit={handleCreateStation} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#123D35]">Add Dispensing Station (10 km Coverage)</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input required value={stCode} onChange={(e) => setStCode(e.target.value)} placeholder="Code (e.g. GS-NDD-06)" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                  <input required value={stName} onChange={(e) => setStName(e.target.value)} placeholder="Station name" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                  <input required value={stVillage} onChange={(e) => setStVillage(e.target.value)} placeholder="Village / Town" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                  <input required value={stAddress} onChange={(e) => setStAddress(e.target.value)} placeholder="Address" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                  <input required value={stPhone} onChange={(e) => setStPhone(e.target.value)} placeholder="Phone" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                  <input required value={stLat} onChange={(e) => setStLat(e.target.value)} placeholder="Latitude" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm font-mono" />
                  <input required value={stLng} onChange={(e) => setStLng(e.target.value)} placeholder="Longitude" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm font-mono" />
                  <button type="submit" className="py-2 px-4 rounded-lg bg-[#123D35] text-white text-sm font-semibold">Add Station</button>
                </div>
              </form>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(data?.stations || []).map((s) => (
                  <div key={s.id} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                    <p className="font-mono text-xs text-[#24332D]/65">{s.code} · {s.coverageRadiusKm} km radius</p>
                    <h3 className="font-bold text-[#123D35] mt-1">{s.name}</h3>
                    <p className="text-xs text-[#24332D]/75 mt-1">{s.address}, {s.village}</p>
                    <p className="text-xs text-[#24332D]/70 mt-2">{s.operatingHours} · {s.status}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'prescriptions' && (
            <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
                  <tr>
                    <th className="px-4 py-3">Rx ID</th>
                    <th className="px-4 py-3">Patient ID</th>
                    <th className="px-4 py-3">Doctor</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EF]">
                  {(data?.prescriptions || []).map((rx) => (
                    <tr key={rx.id}>
                      <td className="px-4 py-3 font-mono">#{rx.id}</td>
                      <td className="px-4 py-3 font-mono">{rx.patientId}</td>
                      <td className="px-4 py-3">{rx.doctorName || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs">{rx.prescriptionDate}</td>
                      <td className="px-4 py-3 capitalize text-xs font-semibold text-[#123D35]">{rx.status.replace(/_/g, ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(tab === 'reports' || tab === 'settings') && (
            <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#123D35]">Platform Audit Log</h2>
              <div className="divide-y divide-[#EEF2EF] text-sm">
                {(data?.auditLogs || []).map((log) => (
                  <div key={log.id} className="py-3 flex flex-wrap justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#123D35]">{log.action} · <span className="font-normal text-[#24332D]/80">{log.summary}</span></p>
                      <p className="text-xs text-[#24332D]/60 capitalize">{log.actorRole} · {log.entityType}</p>
                    </div>
                    <span className="text-xs font-mono text-[#24332D]/60">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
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
