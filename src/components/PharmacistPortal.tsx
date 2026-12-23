import React, { useCallback, useEffect, useState } from 'react';
import {
  Boxes,
  CheckSquare,
  ClipboardList,
  FileCheck2,
  Home,
  Package,
  Printer,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AppShell, type NavItem } from './AppShell.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import type { DispensingStation, MedicationPackRecord, PrescriptionRecord } from '../lib/types.ts';

const WORKFLOW_STEPS = [
  'received',
  'verification_pending',
  'approved',
  'packing_in_progress',
  'pack_verified',
  'ready_for_collection',
  'dispensed',
];

export function PharmacistPortal() {
  const { apiFetch } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [packs, setPacks] = useState<MedicationPackRecord[]>([]);
  const [refills, setRefills] = useState<Array<{
    id: number;
    patientName: string;
    stationName: string;
    medicineSummary: string;
    quantityDispensed: number;
    estimatedRunOutDate: string;
    status: string;
  }>>([]);
  const [inventory, setInventory] = useState<Array<{
    id: number;
    stationId: number;
    stationName: string;
    medicineName: string;
    strength: string;
    form: string;
    stockUnits: number;
    reorderLevel: number;
    expiryDate: string;
    status: string;
  }>>([]);
  const [stations, setStations] = useState<DispensingStation[]>([]);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  // Verification modal state
  const [reviewRx, setReviewRx] = useState<PrescriptionRecord | null>(null);
  const [checks, setChecks] = useState({ read: false, dosage: false, interactions: false, duration: false });
  const [verifyNotes, setVerifyNotes] = useState('');
  const [packDays, setPackDays] = useState(7);

  // Printable label state
  const [printPack, setPrintPack] = useState<MedicationPackRecord | null>(null);

  // Add inventory form
  const [invMed, setInvMed] = useState('');
  const [invStrength, setInvStrength] = useState('');
  const [invUnits, setInvUnits] = useState('200');

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadAll = useCallback(async () => {
    try {
      const [rxR, pkR, rfR, invR, stR] = await Promise.all([
        apiFetch('/api/prescriptions'),
        apiFetch('/api/packs'),
        apiFetch('/api/refills'),
        apiFetch('/api/inventory'),
        fetch('/api/stations'),
      ]);
      if (rxR.ok) setPrescriptions((await rxR.json()).prescriptions || []);
      if (pkR.ok) setPacks((await pkR.json()).packs || []);
      if (rfR.ok) setRefills((await rfR.json()).refills || []);
      if (invR.ok) setInventory((await invR.json()).inventory || []);
      if (stR.ok) setStations((await stR.json()).stations || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleVerifyDecision = async (decision: 'approved' | 'rejected') => {
    if (!reviewRx) return;
    // Save any inline pharmacist corrections first
    await apiFetch(`/api/prescriptions/${reviewRx.id}/medications`, {
      method: 'PATCH',
      body: JSON.stringify({
        doctorName: reviewRx.doctorName,
        medications: reviewRx.medications.map((m) => ({
          medicineName: m.medicineName,
          genericName: m.genericName || '',
          strength: m.strength || '',
          form: m.form || 'Tablet',
          dosage: m.dosage || '1 tablet',
          frequencyCode: (['OD', 'BD', 'TDS', 'HS', 'SOS'].includes(m.frequencyCode) ? m.frequencyCode : 'OD') as 'OD' | 'BD' | 'TDS' | 'HS' | 'SOS',
          morningQty: Number(m.morningQty) || 0,
          afternoonQty: Number(m.afternoonQty) || 0,
          nightQty: Number(m.nightQty) || 0,
          durationDays: Number(m.durationDays) || 30,
          foodTiming: (['before_food', 'after_food', 'with_food', 'bedtime', 'anytime'].includes(m.foodTiming) ? m.foodTiming : 'after_food') as 'before_food' | 'after_food' | 'with_food' | 'bedtime' | 'anytime',
          instructionsVerified: m.instructionsVerified || '',
          unclearFlag: false,
        })),
      }),
    });

    const res = await apiFetch(`/api/pharmacist/prescriptions/${reviewRx.id}/verify`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        checklistReadability: checks.read,
        checklistDosage: checks.dosage,
        checklistInteractions: checks.interactions,
        checklistDuration: checks.duration,
        notes: verifyNotes,
        packDays,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast('err', json.error || 'Verification failed.');
      return;
    }
    showToast(
      'ok',
      decision === 'approved'
        ? `Approved Rx #${reviewRx.id}. Active patient schedule and pre-sorted pack generated.`
        : `Rejected Rx #${reviewRx.id}. Patient has been notified.`,
    );
    setReviewRx(null);
    setChecks({ read: false, dosage: false, interactions: false, duration: false });
    setVerifyNotes('');
    await loadAll();
  };

  const updatePack = async (packId: number, patch: Record<string, unknown>) => {
    const res = await apiFetch(`/api/packs/${packId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast('err', json.error || 'Could not update medication pack.');
      return;
    }
    showToast('ok', 'Medication pack updated.');
    await loadAll();
  };

  const pendingRx = prescriptions.filter((p) => p.status === 'pending_verification' || p.status === 'extracted' || p.status === 'uploaded');
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'incoming', label: 'Incoming Prescriptions', icon: ClipboardList, badge: pendingRx.length },
    { id: 'verification', label: 'Verification', icon: FileCheck2 },
    { id: 'packs', label: 'Medication Packs', icon: Package, badge: packs.filter((p) => p.workflowStatus === 'packing_in_progress').length },
    { id: 'requests', label: 'Dispensing Requests', icon: CheckSquare, badge: refills.filter((r) => r.status === 'requested').length },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'patients', label: 'Patients', icon: Users },
    { id: 'settings', label: 'Station Settings', icon: Settings },
  ];

  const uniquePatients = Array.from(
    new Map(prescriptions.map((p) => [p.patientId, p.patientName || `Patient #${p.patientId}`])).entries(),
  );

  return (
    <AppShell
      roleLabel="Pharmacist Portal"
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      title="Dispensing Station Operations"
      subtitle="Verify prescriptions, prepare Morning / Afternoon / Night packs, and print patient labels"
    >
      {toast && (
        <div
          className={`mb-5 px-4 py-3 rounded-xl border text-sm font-medium flex justify-between gap-4 ${
            toast.type === 'ok' ? 'bg-[#E5F1E8] border-[#123D35]/30 text-[#123D35]' : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="text-xs underline">Dismiss</button>
        </div>
      )}

      {loading ? (
        <div className="h-40 rounded-xl bg-white border border-[#DCE6DF] animate-pulse" />
      ) : (
        <>
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Awaiting Verification</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">{pendingRx.length}</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Packs in Preparation</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">
                    {packs.filter((p) => p.workflowStatus === 'packing_in_progress').length}
                  </p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Ready for Collection</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">
                    {packs.filter((p) => p.workflowStatus === 'ready_for_collection').length}
                  </p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Low-Stock Medicines</p>
                  <p className="text-3xl font-bold text-[#D49A55] tabular-nums mt-1">
                    {inventory.filter((i) => i.status !== 'in_stock').length}
                  </p>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-bold text-[#123D35]">Prescription Queue</h2>
                    <button type="button" onClick={() => setTab('verification')} className="text-xs font-semibold text-[#123D35] underline">Open verification</button>
                  </div>
                  <div className="space-y-3">
                    {pendingRx.length === 0 ? (
                      <p className="text-sm text-[#24332D]/60">All incoming prescriptions have been verified.</p>
                    ) : (
                      pendingRx.map((rx) => (
                        <div key={rx.id} className="p-4 rounded-xl bg-[#F6F8F6] flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-[#123D35]">{rx.patientName}</p>
                            <p className="text-xs text-[#24332D]/70 mt-0.5">Rx #{rx.id} · {rx.medications.length} line(s) · {rx.status.replace(/_/g, ' ')}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewRx(rx);
                              setTab('verification');
                            }}
                            className="px-3.5 py-2 rounded-lg bg-[#123D35] text-white text-xs font-semibold"
                          >
                            Verify Now
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-bold text-[#123D35]">Active Medication Packs</h2>
                    <button type="button" onClick={() => setTab('packs')} className="text-xs font-semibold text-[#123D35] underline">Manage packs</button>
                  </div>
                  <div className="space-y-3">
                    {packs.slice(0, 4).map((pk) => (
                      <div key={pk.id} className="p-4 rounded-xl bg-[#F6F8F6] flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold font-mono text-sm text-[#123D35]">{pk.packCode}</p>
                          <p className="text-xs text-[#24332D]/70">{pk.patientName} · {pk.daysSupply}-day pack</p>
                        </div>
                        <span className="text-xs font-semibold text-[#123D35] capitalize">{pk.workflowStatus.replace(/_/g, ' ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {(tab === 'incoming' || tab === 'verification') && (
            <div className="space-y-6">
              {reviewRx ? (
                <div className="surface-card bg-white rounded-2xl border border-[#123D35]/40 p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-bold text-[#123D35]">Verify Prescription #{reviewRx.id} — {reviewRx.patientName}</h2>
                      <p className="text-xs text-[#24332D]/70 mt-0.5">Compare the original prescription against AI-extracted lines before approving.</p>
                    </div>
                    <button type="button" onClick={() => setReviewRx(null)} className="p-2 rounded-lg border border-[#DCE6DF]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5">
                      {reviewRx.fileDataBase64 && reviewRx.fileMimeType !== 'application/pdf' ? (
                        <img
                          src={`data:${reviewRx.fileMimeType};base64,${reviewRx.fileDataBase64}`}
                          alt="Uploaded prescription"
                          className="w-full rounded-xl border border-[#DCE6DF] object-contain bg-[#F6F8F6] max-h-[420px]"
                        />
                      ) : reviewRx.fileUrl ? (
                        <img
                          src={reviewRx.fileUrl}
                          alt="Sample prescription"
                          className="w-full rounded-xl border border-[#DCE6DF] object-contain bg-[#F6F8F6] max-h-[420px]"
                        />
                      ) : (
                        <div className="h-64 rounded-xl bg-[#E5F1E8]/50 flex items-center justify-center text-sm text-[#123D35]">
                          PDF Preview · {reviewRx.fileOriginalName}
                        </div>
                      )}
                      {reviewRx.aiUnclearNotes && (
                        <p className="mt-3 p-3 rounded-lg bg-[#F5E6C8]/65 text-xs text-[#24332D]">
                          <strong>AI Flag Note:</strong> {reviewRx.aiUnclearNotes}
                        </p>
                      )}
                    </div>

                    <div className="lg:col-span-7 space-y-4">
                      <h3 className="text-sm font-bold text-[#123D35]">Medication Lines (Editable)</h3>
                      <div className="space-y-2.5">
                        {reviewRx.medications.map((m, idx) => (
                          <div key={m.id || idx} className={`p-3 rounded-xl border space-y-2 ${m.unclearFlag ? 'bg-amber-50/70 border-[#D49A55]' : 'bg-[#F6F8F6] border-[#DCE6DF]'}`}>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <input
                                value={m.medicineName}
                                onChange={(e) => {
                                  const next = [...reviewRx.medications];
                                  next[idx] = { ...m, medicineName: e.target.value };
                                  setReviewRx({ ...reviewRx, medications: next });
                                }}
                                className="px-2.5 py-1.5 rounded border border-[#C8DCCD] text-xs bg-white font-semibold"
                                placeholder="Medicine"
                              />
                              <input
                                value={m.strength}
                                onChange={(e) => {
                                  const next = [...reviewRx.medications];
                                  next[idx] = { ...m, strength: e.target.value };
                                  setReviewRx({ ...reviewRx, medications: next });
                                }}
                                className="px-2.5 py-1.5 rounded border border-[#C8DCCD] text-xs bg-white"
                                placeholder="Strength"
                              />
                              <div className="flex gap-1 items-center text-[11px] font-mono">
                                <input
                                  type="number"
                                  min={0}
                                  value={m.morningQty}
                                  onChange={(e) => {
                                    const next = [...reviewRx.medications];
                                    next[idx] = { ...m, morningQty: Number(e.target.value) };
                                    setReviewRx({ ...reviewRx, medications: next });
                                  }}
                                  className="w-10 px-1 py-1 rounded border border-[#C8DCCD] bg-white text-center"
                                  title="Morning"
                                />
                                <span>-</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={m.afternoonQty}
                                  onChange={(e) => {
                                    const next = [...reviewRx.medications];
                                    next[idx] = { ...m, afternoonQty: Number(e.target.value) };
                                    setReviewRx({ ...reviewRx, medications: next });
                                  }}
                                  className="w-10 px-1 py-1 rounded border border-[#C8DCCD] bg-white text-center"
                                  title="Afternoon"
                                />
                                <span>-</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={m.nightQty}
                                  onChange={(e) => {
                                    const next = [...reviewRx.medications];
                                    next[idx] = { ...m, nightQty: Number(e.target.value) };
                                    setReviewRx({ ...reviewRx, medications: next });
                                  }}
                                  className="w-10 px-1 py-1 rounded border border-[#C8DCCD] bg-white text-center"
                                  title="Night"
                                />
                              </div>
                              <input
                                type="number"
                                min={1}
                                value={m.durationDays}
                                onChange={(e) => {
                                  const next = [...reviewRx.medications];
                                  next[idx] = { ...m, durationDays: Number(e.target.value) };
                                  setReviewRx({ ...reviewRx, medications: next });
                                }}
                                className="px-2 py-1.5 rounded border border-[#C8DCCD] text-xs bg-white tabular-nums"
                                placeholder="Days"
                              />
                            </div>
                            <input
                              value={m.instructionsVerified || ''}
                              onChange={(e) => {
                                const next = [...reviewRx.medications];
                                next[idx] = { ...m, instructionsVerified: e.target.value };
                                setReviewRx({ ...reviewRx, medications: next });
                              }}
                              className="w-full px-2.5 py-1.5 rounded border border-[#C8DCCD] text-xs bg-white"
                              placeholder="Pharmacist-confirmed administration instructions"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="pt-3 border-t border-[#DCE6DF] space-y-2">
                        <p className="text-sm font-bold text-[#123D35]">Mandatory 4-Point Verification Checklist</p>
                        {[
                          { key: 'read', label: 'Prescription image is legible and patient identity matches' },
                          { key: 'dosage', label: 'Medicine names, strengths, and Morning/Afternoon/Night dosages verified' },
                          { key: 'interactions', label: 'No obvious allergy or duplicate therapy conflicts observed' },
                          { key: 'duration', label: 'Supply duration and refill count confirmed' },
                        ].map((item) => (
                          <label key={item.key} className="flex items-center gap-2.5 text-sm p-2 rounded-lg bg-[#F6F8F6] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checks[item.key as keyof typeof checks]}
                              onChange={(e) => setChecks({ ...checks, [item.key]: e.target.checked })}
                              className="w-4 h-4 accent-[#123D35]"
                            />
                            <span>{item.label}</span>
                          </label>
                        ))}
                      </div>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-[#123D35] mb-1">Pharmacist Notes</label>
                          <input
                            value={verifyNotes}
                            onChange={(e) => setVerifyNotes(e.target.value)}
                            placeholder="Optional counseling notes or rejection reason"
                            className="w-full px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#123D35] mb-1">Pack Supply (Days)</label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={packDays}
                            onChange={(e) => setPackDays(Number(e.target.value) || 7)}
                            className="w-full px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision('approved')}
                          className="px-5 py-2.5 rounded-lg bg-[#123D35] text-white text-sm font-semibold hover:bg-[#0B2A24]"
                        >
                          Approve & Generate Schedule + Pack
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision('rejected')}
                          className="px-5 py-2.5 rounded-lg border border-red-300 text-red-800 text-sm font-semibold hover:bg-red-50"
                        >
                          Reject Prescription
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
                    <tr>
                      <th className="px-4 py-3">Rx ID</th>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Doctor</th>
                      <th className="px-4 py-3">Lines</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EF]">
                    {prescriptions.map((rx) => (
                      <tr key={rx.id} className="hover:bg-[#F6F8F6]/60">
                        <td className="px-4 py-3 font-mono tabular-nums">#{rx.id}</td>
                        <td className="px-4 py-3 font-semibold text-[#123D35]">{rx.patientName}</td>
                        <td className="px-4 py-3 text-[#24332D]/80">{rx.doctorName || '—'}</td>
                        <td className="px-4 py-3 tabular-nums">{rx.medications.length}</td>
                        <td className="px-4 py-3 capitalize text-xs font-semibold text-[#123D35]">{rx.status.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setReviewRx(rx)}
                            className="px-3 py-1.5 rounded-lg bg-[#E5F1E8] text-[#123D35] text-xs font-semibold hover:bg-[#D4E8D9]"
                          >
                            {rx.status === 'approved' ? 'View' : 'Review'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'packs' && (
            <div className="space-y-5">
              {packs.map((pk) => {
                const allChecked = pk.checkIdentity && pk.checkCount && pk.checkLabels && pk.checkExpiry;
                return (
                  <div key={pk.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="font-mono text-xs text-[#24332D]/70">{pk.packCode} · {pk.stationName}</p>
                        <h3 className="text-xl font-bold text-[#123D35] mt-0.5">{pk.patientName} — {pk.daysSupply}-Day Pre-Sorted Pack</h3>
                        <p className="text-xs text-[#24332D]/75 tabular-nums mt-1">
                          {pk.startDate} to {pk.endDate} · Morning: {pk.totalMorningTablets} · Afternoon: {pk.totalAfternoonTablets} · Night: {pk.totalNightTablets}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPrintPack(pk)}
                        className="px-4 py-2 rounded-lg border border-[#123D35] text-[#123D35] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#E5F1E8]"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Printable Label</span>
                      </button>
                    </div>

                    {/* Workflow progress bar */}
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {WORKFLOW_STEPS.map((st) => {
                        const active = pk.workflowStatus === st;
                        const passed = WORKFLOW_STEPS.indexOf(pk.workflowStatus) >= WORKFLOW_STEPS.indexOf(st);
                        return (
                          <span
                            key={st}
                            className={`px-2.5 py-1 rounded-md font-medium capitalize ${
                              active ? 'bg-[#123D35] text-white' : passed ? 'bg-[#E5F1E8] text-[#123D35]' : 'bg-[#F6F8F6] text-[#24332D]/50'
                            }`}
                          >
                            {st.replace(/_/g, ' ')}
                          </span>
                        );
                      })}
                    </div>

                    {/* Mandatory final packing checklist */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      {[
                        { key: 'checkIdentity', label: 'Patient ID & Rx match' },
                        { key: 'checkCount', label: 'Exact tablet counts checked' },
                        { key: 'checkLabels', label: 'Day/Time labels legible' },
                        { key: 'checkExpiry', label: 'Batch & expiry verified' },
                      ].map((ck) => (
                        <label key={ck.key} className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F6F8F6] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(pk[ck.key as keyof typeof pk])}
                            onChange={(e) => updatePack(pk.id, { [ck.key]: e.target.checked })}
                            className="w-4 h-4 accent-[#123D35]"
                          />
                          <span>{ck.label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!allChecked}
                        onClick={() => updatePack(pk.id, { workflowStatus: 'pack_verified' })}
                        className="px-3.5 py-2 rounded-lg border border-[#C8DCCD] text-xs font-semibold text-[#123D35] disabled:opacity-40"
                      >
                        Mark Pack Verified
                      </button>
                      <button
                        type="button"
                        disabled={!allChecked}
                        onClick={() => updatePack(pk.id, { workflowStatus: 'ready_for_collection' })}
                        className="px-3.5 py-2 rounded-lg bg-[#123D35] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Ready for Collection
                      </button>
                      <button
                        type="button"
                        disabled={!allChecked}
                        onClick={() => updatePack(pk.id, { workflowStatus: 'dispensed' })}
                        className="px-3.5 py-2 rounded-lg bg-[#D49A55] text-[#123D35] text-xs font-semibold disabled:opacity-40"
                      >
                        Mark Dispensed
                      </button>
                      {!allChecked && (
                        <span className="text-xs text-[#24332D]/60 self-center">
                          Complete all 4 verification boxes to unlock release actions.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Printable Label Modal */}
              {printPack && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                  <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                    <div id="printable-pack-label" className="border-2 border-[#123D35] rounded-xl p-6 space-y-4">
                      <div className="flex justify-between items-start border-b border-[#123D35]/30 pb-3">
                        <div>
                          <h2 className="text-xl font-bold text-[#123D35]">MediBridge — Pre-Sorted Pack Label</h2>
                          <p className="text-xs text-[#24332D]/75">{printPack.stationName}</p>
                        </div>
                        <p className="font-mono font-bold text-[#123D35]">{printPack.packCode}</p>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2 text-sm">
                        <p><strong>Patient:</strong> {printPack.patientName}</p>
                        <p className="tabular-nums"><strong>Supply Dates:</strong> {printPack.startDate} to {printPack.endDate}</p>
                        <p className="tabular-nums"><strong>Total Tablets:</strong> M:{printPack.totalMorningTablets} · A:{printPack.totalAfternoonTablets} · N:{printPack.totalNightTablets}</p>
                        <p><strong>Verification:</strong> Pharmacist Confirmed</p>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-xs pt-2">
                        {(['morning', 'afternoon', 'night'] as const).map((slot) => {
                          const slotItems = (printPack.items || []).filter((i) => i.dayNumber === 1 && i.timeSlot === slot);
                          return (
                            <div key={slot} className="border border-[#123D35]/30 rounded-lg p-3 bg-[#F6F8F6]">
                              <p className="font-bold text-[#123D35] uppercase mb-1.5">{slot}</p>
                              {slotItems.length === 0 ? (
                                <p className="text-[#24332D]/50">No dose</p>
                              ) : (
                                slotItems.map((it) => (
                                  <p key={it.id} className="mb-1">
                                    <strong>{it.medicineName}</strong> {it.strength} × {it.quantity}
                                  </p>
                                ))
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-[#24332D]/70 pt-2 border-t border-[#DCE6DF]">
                        Keep out of reach of children. Do not change dosage without consulting your doctor or pharmacist. Demo label only.
                      </p>
                    </div>
                    <div className="flex justify-end gap-3">
                      <button type="button" onClick={() => setPrintPack(null)} className="px-4 py-2 rounded-lg border border-[#DCE6DF] text-sm font-semibold">
                        Close
                      </button>
                      <button type="button" onClick={() => window.print()} className="px-5 py-2 rounded-lg bg-[#123D35] text-white text-sm font-semibold flex items-center gap-2">
                        <Printer className="w-4 h-4" />
                        <span>Print Label</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'requests' && (
            <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
                  <tr>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Medicines</th>
                    <th className="px-4 py-3">Run-Out</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EF]">
                  {refills.map((rf) => (
                    <tr key={rf.id}>
                      <td className="px-4 py-3 font-semibold text-[#123D35]">{rf.patientName}</td>
                      <td className="px-4 py-3">{rf.medicineSummary}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs">{rf.estimatedRunOutDate}</td>
                      <td className="px-4 py-3 capitalize text-xs font-semibold">{rf.status.replace('_', ' ')}</td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {(['preparing', 'ready', 'collected'] as const).map((nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/refills/${rf.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: nextStatus }),
                              });
                              showToast('ok', `Refill marked ${nextStatus}.`);
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded bg-[#E5F1E8] text-[#123D35] text-xs font-semibold capitalize hover:bg-[#D4E8D9]"
                          >
                            {nextStatus}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const stId = stations[0]?.id;
                  if (!stId) return;
                  const res = await apiFetch('/api/inventory', {
                    method: 'POST',
                    body: JSON.stringify({
                      stationId: stId,
                      medicineName: invMed,
                      strength: invStrength,
                      stockUnits: parseInt(invUnits, 10) || 100,
                    }),
                  });
                  if (res.ok) {
                    setInvMed('');
                    setInvStrength('');
                    showToast('ok', 'Inventory item added.');
                    await loadAll();
                  }
                }}
                className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-5 grid sm:grid-cols-4 gap-3 items-end"
              >
                <input required value={invMed} onChange={(e) => setInvMed(e.target.value)} placeholder="Medicine name" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                <input value={invStrength} onChange={(e) => setInvStrength(e.target.value)} placeholder="Strength (e.g. 500 mg)" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm" />
                <input type="number" value={invUnits} onChange={(e) => setInvUnits(e.target.value)} placeholder="Units" className="px-3 py-2 rounded-lg border border-[#C8DCCD] text-sm tabular-nums" />
                <button type="submit" className="py-2 px-4 rounded-lg bg-[#123D35] text-white text-sm font-semibold">Add Stock</button>
              </form>

              <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F6F8F6] text-xs font-semibold text-[#123D35] border-b border-[#DCE6DF]">
                    <tr>
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">Station</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3 text-right">Stock</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Restock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EF]">
                    {inventory.map((it) => (
                      <tr key={it.id}>
                        <td className="px-4 py-3 font-semibold text-[#123D35]">{it.medicineName} {it.strength}</td>
                        <td className="px-4 py-3 text-xs">{it.stationName}</td>
                        <td className="px-4 py-3 font-mono text-xs">{it.expiryDate}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{it.stockUnits}</td>
                        <td className={`px-4 py-3 text-xs font-semibold capitalize ${it.status === 'low_stock' ? 'text-amber-700' : 'text-[#123D35]'}`}>
                          {it.status.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/inventory/${it.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ stockUnits: it.stockUnits + 100 }),
                              });
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded bg-[#E5F1E8] text-[#123D35] text-xs font-semibold"
                          >
                            +100 units
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'patients' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {uniquePatients.map(([pid, pname]) => (
                <div key={pid} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="font-bold text-[#123D35]">{pname}</p>
                  <p className="text-xs text-[#24332D]/70 mt-1 tabular-nums">
                    Prescriptions: {prescriptions.filter((p) => p.patientId === pid).length} · Packs: {packs.filter((pk) => pk.patientId === pid).length}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid md:grid-cols-2 gap-4">
              {stations.map((st) => (
                <div key={st.id} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5 space-y-3">
                  <div>
                    <p className="font-mono text-xs text-[#24332D]/65">{st.code}</p>
                    <h3 className="font-bold text-[#123D35]">{st.name}</h3>
                    <p className="text-xs text-[#24332D]/75">{st.address} · {st.operatingHours}</p>
                  </div>
                  <div className="flex gap-2">
                    {(['open', 'busy', 'closed'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/stations/${st.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status }),
                          });
                          showToast('ok', `${st.name} set to ${status}.`);
                          await loadAll();
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                          st.status === status ? 'bg-[#123D35] text-white' : 'bg-[#F6F8F6] text-[#24332D]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
