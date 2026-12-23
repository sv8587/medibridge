import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  MapPin,
  Moon,
  Pill,
  RefreshCw,
  Send,
  Sun,
  Sunset,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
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
import { LANG_LABELS, speakText, stopSpeaking, t, type LangCode } from '../lib/i18n.ts';
import type {
  DispensingStation,
  MedicationPackRecord,
  MedicationScheduleItem,
  PrescriptionRecord,
} from '../lib/types.ts';

interface DashboardData {
  profile: Record<string, unknown> | null;
  station: DispensingStation | null;
  schedules: MedicationScheduleItem[];
  adherence: {
    percent: number;
    takenCount: number;
    missedCount: number;
    totalLogged: number;
    trend: Array<{ date: string; label: string; taken: number; missed: number; delayed: number }>;
    recentLogs: Array<{
      id: number;
      logDate: string;
      timeSlot: string;
      medicineName: string;
      status: string;
      caregiverNotified: boolean;
    }>;
  };
  refills: Array<{
    id: number;
    medicineSummary: string;
    quantityDispensed: number;
    dailyConsumption: number;
    estimatedRunOutDate: string;
    status: string;
    notes: string;
  }>;
  packs: MedicationPackRecord[];
  reminders: Array<{
    id: number;
    scheduleId: number | null;
    reminderTime: string;
    language: LangCode;
    voiceEnabled: boolean;
    enabled: boolean;
    lastAcknowledgedAt: string | null;
  }>;
  notifications: Array<{ id: number; title: string; message: string; category: string; isRead: boolean }>;
  prescriptionsCount: number;
  openSideEffectsCount: number;
  caregiverLinks: Array<{
    id: number;
    caregiverName: string;
    caregiverEmail: string;
    caregiverPhone: string;
    relationship: string;
    consentStatus: string;
    canViewSchedule: boolean;
    canViewAdherence: boolean;
    canReceiveMissedDoseAlerts: boolean;
    canViewRefills: boolean;
  }>;
}

export function PatientPortal() {
  const {
    user,
    language,
    setLanguage,
    largeText,
    setLargeText,
    highContrast,
    setHighContrast,
    apiFetch,
    refreshMe,
  } = useAuth();
  const strings = t(language);

  const [tab, setTab] = useState('home');
  const [data, setData] = useState<DashboardData | null>(null);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [stations, setStations] = useState<DispensingStation[]>([]);
  const [sideEffects, setSideEffects] = useState<Array<{
    id: number;
    medicationName: string;
    symptomTitle: string;
    description: string;
    severity: string;
    isRedFlag: boolean;
    aiTriageSummary: string;
    aiEmergencyGuidance: string;
    status: string;
    doctorResponse: string;
    createdAt: string;
  }>>([]);
  const [chatHistory, setChatHistory] = useState<Array<{
    id: number;
    role: string;
    language: string;
    content: string;
    safetyWarning: string;
  }>>([]);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  // Upload & OCR states
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState<number | null>(null);
  const [doctorNameInput, setDoctorNameInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [editingRx, setEditingRx] = useState<PrescriptionRecord | null>(null);

  // Copilot states
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [explainingMedId, setExplainingMedId] = useState<number | null>(null);
  const [medExplanations, setMedExplanations] = useState<Record<number, string>>({});

  // Side-effect form
  const [seMed, setSeMed] = useState('');
  const [seTitle, setSeTitle] = useState('');
  const [seDesc, setSeDesc] = useState('');
  const [seSeverity, setSeSeverity] = useState<'mild' | 'moderate' | 'severe'>('mild');
  const [seSubmitting, setSeSubmitting] = useState(false);

  // Caregiver form
  const [cgEmail, setCgEmail] = useState('anita.family@demo.medibridge');
  const [cgRel, setCgRel] = useState('Family Member');

  // Profile form
  const [profName, setProfName] = useState(user?.fullName || '');
  const [profPhone, setProfPhone] = useState(user?.phone || '');
  const [profVillage, setProfVillage] = useState('');
  const [profEmergName, setProfEmergName] = useState('');
  const [profEmergPhone, setProfEmergPhone] = useState('');
  const [profAllergies, setProfAllergies] = useState('');

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadAll = useCallback(async () => {
    try {
      const [dRes, rxRes, stRes, seRes, aiRes] = await Promise.all([
        apiFetch('/api/patient/dashboard'),
        apiFetch('/api/prescriptions'),
        fetch('/api/stations?lat=22.5812&lng=72.9214'),
        apiFetch('/api/side-effects'),
        apiFetch('/api/ai/history'),
      ]);
      if (dRes.ok) {
        const dJson = await dRes.json();
        setData(dJson);
        if (dJson.profile) {
          setProfVillage(String(dJson.profile.village || ''));
          setProfEmergName(String(dJson.profile.emergencyContactName || ''));
          setProfEmergPhone(String(dJson.profile.emergencyContactPhone || ''));
          setProfAllergies(String(dJson.profile.allergies || ''));
        }
      }
      if (rxRes.ok) setPrescriptions((await rxRes.json()).prescriptions || []);
      if (stRes.ok) setStations((await stRes.json()).stations || []);
      if (seRes.ok) setSideEffects((await seRes.json()).reports || []);
      if (aiRes.ok) setChatHistory((await aiRes.json()).messages || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const logDose = async (scheduleId: number, status: 'taken' | 'missed' | 'delayed') => {
    const res = await apiFetch('/api/doses/log', {
      method: 'POST',
      body: JSON.stringify({ scheduleId, status, delayMinutes: status === 'delayed' ? 30 : 0 }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast('err', json.error || 'Could not record dose.');
      return;
    }
    showToast(
      'ok',
      status === 'missed' && json.caregiverNotified
        ? 'Dose marked missed. Your linked caregiver was notified per your consent.'
        : `Dose recorded as ${status}.`,
    );
    await loadAll();
    await refreshMe();
  };

  const handleUploadRx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    const maxUploadBytes = 3 * 1024 * 1024;
    if (selectedFile.size > maxUploadBytes) {
      showToast('err', 'Please choose a prescription file smaller than 3 MB for online upload.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('doctorName', doctorNameInput);
      const res = await apiFetch('/api/prescriptions/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      setSelectedFile(null);
      setDoctorNameInput('');
      showToast('ok', 'Prescription uploaded. You can now extract details with AI OCR.');
      await loadAll();
      setEditingRx(json.prescription);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleExtractRx = async (rxId: number) => {
    setExtractingId(rxId);
    try {
      const res = await apiFetch(`/api/prescriptions/${rxId}/extract`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI extraction failed.');
      setEditingRx(json.prescription);
      showToast('ok', 'AI extracted unverified medication lines. Review and correct before submitting to your pharmacist.');
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleSaveAndSubmitRx = async (rx: PrescriptionRecord, submitNow: boolean) => {
    try {
      const saveRes = await apiFetch(`/api/prescriptions/${rx.id}/medications`, {
        method: 'PATCH',
        body: JSON.stringify({
          doctorName: rx.doctorName,
          medications: rx.medications.map((m) => ({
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
            unclearFlag: m.unclearFlag,
          })),
        }),
      });
      if (!saveRes.ok) throw new Error('Could not save corrections.');
      if (submitNow) {
        const subRes = await apiFetch(`/api/prescriptions/${rx.id}/submit`, { method: 'POST' });
        if (!subRes.ok) throw new Error('Could not submit prescription.');
        showToast('ok', 'Sent to pharmacist verification queue.');
      } else {
        showToast('ok', 'Saved medication corrections.');
      }
      setEditingRx(null);
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleExplainMed = async (med: MedicationScheduleItem) => {
    setExplainingMedId(med.id);
    try {
      const res = await apiFetch('/api/ai/explain-medication', {
        method: 'POST',
        body: JSON.stringify({
          medicineName: med.medicineName,
          strength: med.strength,
          dosage: med.dosage,
          timeSlot: med.timeSlot,
          foodTiming: med.foodTiming,
          instructions: med.instructions,
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load explanation.');
      setMedExplanations((prev) => ({ ...prev, [med.id]: json.explanation }));
      speakText(json.explanation, language);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Explanation failed.');
    } finally {
      setExplainingMedId(null);
    }
  };

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatLoading) return;
    setChatLoading(true);
    setChatInput('');
    setChatHistory((prev) => [
      ...prev,
      { id: Date.now(), role: 'user', language, content: q, safetyWarning: '' },
    ]);
    try {
      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: q, language }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Care Copilot unavailable.');
      setChatHistory((prev) => [...prev, json.message]);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not reach Care Copilot.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleReportSideEffect = async (e: React.FormEvent) => {
    e.preventDefault();
    setSeSubmitting(true);
    try {
      const res = await apiFetch('/api/side-effects', {
        method: 'POST',
        body: JSON.stringify({
          medicationName: seMed,
          symptomTitle: seTitle,
          description: seDesc,
          severity: seSeverity,
          onsetTime: 'Today',
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit report.');
      setSeTitle('');
      setSeDesc('');
      setSeMed('');
      showToast(
        json.triage?.isRedFlag ? 'err' : 'ok',
        json.triage?.isRedFlag
          ? 'URGENT: Flagged and escalated to your doctor immediately. Call 108 / 112 for emergencies.'
          : 'Side-effect report saved and queued for doctor review.',
      );
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to submit.');
    } finally {
      setSeSubmitting(false);
    }
  };

  const handleAssignStation = async (station: DispensingStation) => {
    const res = await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ assignedStationId: station.id }),
    });
    if (res.ok) {
      showToast('ok', `Assigned dispensing station updated to ${station.name}.`);
      await loadAll();
    }
  };

  const navItems: NavItem[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'prescriptions', label: 'My Prescriptions', icon: FileText, badge: prescriptions.filter((p) => p.status === 'pending_verification').length },
    { id: 'medicines', label: 'My Medicines', icon: Pill },
    { id: 'reminders', label: 'Reminders', icon: Bell },
    { id: 'copilot', label: 'AI Care Copilot', icon: Bot },
    { id: 'station', label: 'Find Dispensing Station', icon: MapPin },
    { id: 'side-effects', label: 'Side Effects', icon: AlertTriangle, badge: data?.openSideEffectsCount },
    { id: 'family', label: 'Family', icon: Users },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const groupedSchedules = {
    morning: data?.schedules.filter((s) => s.timeSlot === 'morning') || [],
    afternoon: data?.schedules.filter((s) => s.timeSlot === 'afternoon') || [],
    night: data?.schedules.filter((s) => s.timeSlot === 'night') || [],
  };

  const nextMed = data?.schedules.find((s) => s.todayStatus === 'upcoming') || data?.schedules[0];

  const pageTitleMap: Record<string, { title: string; sub: string }> = {
    home: { title: `${strings.welcomeBack}, ${user?.fullName?.split(' ')[0] || 'Patient'}`, sub: "Today's medication schedule, adherence, and dispensing pack status" },
    prescriptions: { title: 'My Prescriptions', sub: 'Upload prescriptions, review AI OCR extraction, and submit for pharmacist verification' },
    medicines: { title: 'My Medicines', sub: 'Pharmacist-approved Morning, Afternoon, and Night schedule with refills' },
    reminders: { title: 'Reminders', sub: 'Local-language voice and browser medication reminders' },
    copilot: { title: 'AI Care Copilot', sub: 'Simple explanations in Gujarati, Hindi, or English strictly from verified records' },
    station: { title: 'Find Dispensing Station', sub: 'Locate your nearest 10 km dispensing hub and track medication packs' },
    'side-effects': { title: 'Side Effects & Escalations', sub: 'Report symptoms safely with automatic doctor escalation for red flags' },
    family: { title: 'Family & Consent', sub: 'Manage caregiver linking and control exactly what family members can see' },
    profile: { title: 'Profile & Accessibility', sub: 'Language, text size, contrast, emergency contact, and medical context' },
  };

  const currentMeta = pageTitleMap[tab] || pageTitleMap['home'];

  return (
    <AppShell
      roleLabel="Patient Portal"
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      title={currentMeta.title}
      subtitle={currentMeta.sub}
    >
      {toast && (
        <div
          className={`mb-5 px-4 py-3 rounded-xl border text-sm font-medium flex items-center justify-between gap-4 ${
            toast.type === 'ok'
              ? 'bg-[#E5F1E8] border-[#123D35]/30 text-[#123D35]'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-[#DCE6DF] animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* HOME TAB */}
          {tab === 'home' && (
            <div className="space-y-6">
              {/* Top Metric Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">{strings.adherenceProgress}</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">
                    {data?.adherence.percent ?? 100}%
                  </p>
                  <p className="text-xs text-[#24332D]/70 mt-1 tabular-nums">
                    {data?.adherence.takenCount ?? 0} taken · {data?.adherence.missedCount ?? 0} missed
                  </p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Active Medicines</p>
                  <p className="text-3xl font-bold text-[#123D35] tabular-nums mt-1">
                    {data?.schedules.length ?? 0}
                  </p>
                  <p className="text-xs text-[#24332D]/70 mt-1">Pharmacist-verified daily slots</p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">Medication Packs</p>
                  <p className="text-xl font-bold text-[#123D35] mt-2 truncate">
                    {data?.packs[0]?.workflowStatus.replace(/_/g, ' ') || 'None yet'}
                  </p>
                  <p className="text-xs text-[#24332D]/70 mt-1 font-mono">
                    {data?.packs[0]?.packCode || 'Awaiting Rx approval'}
                  </p>
                </div>
                <div className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5">
                  <p className="text-xs text-[#24332D]/65 font-medium">{strings.upcomingRefills}</p>
                  <p className="text-xl font-bold text-[#123D35] mt-2 tabular-nums">
                    {data?.refills[0]?.estimatedRunOutDate || 'N/A'}
                  </p>
                  <p className="text-xs text-[#24332D]/70 mt-1">
                    Status: {data?.refills[0]?.status.replace('_', ' ') || 'No active refills'}
                  </p>
                </div>
              </div>

              {/* Next Medication Highlight + Quick Actions */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-[#123D35] text-white rounded-2xl p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-[#E5F1E8]/80 font-medium">{strings.nextDose}</p>
                    {nextMed ? (
                      <>
                        <h2 className="text-2xl sm:text-3xl font-bold mt-1">
                          {nextMed.medicineName} {nextMed.strength}
                        </h2>
                        <p className="text-sm text-[#E5F1E8]/90 mt-2">
                          {nextMed.dosage} · {nextMed.timeSlot} ({nextMed.scheduledTime}) · {nextMed.foodTiming.replace('_', ' ')}
                        </p>
                        <p className="text-sm text-[#F5E6C8] mt-3">{nextMed.instructions}</p>
                        <div className="flex flex-wrap gap-3 mt-5">
                          <button
                            type="button"
                            onClick={() => logDose(nextMed.id, 'taken')}
                            className="px-5 py-2.5 rounded-lg bg-[#E5F1E8] text-[#123D35] font-semibold text-sm hover:bg-white transition-colors min-h-[44px]"
                          >
                            {strings.markTaken}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              speakText(
                                strings.voiceReminderTemplate(
                                  nextMed.medicineName,
                                  nextMed.dosage,
                                  nextMed.timeSlot,
                                  nextMed.foodTiming,
                                ),
                                language,
                              )
                            }
                            className="px-4 py-2.5 rounded-lg bg-white/15 text-white font-medium text-sm hover:bg-white/25 transition-colors flex items-center gap-2 min-h-[44px]"
                          >
                            <Volume2 className="w-4 h-4" />
                            <span>{strings.listenVoice}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('copilot')}
                            className="px-4 py-2.5 rounded-lg border border-white/25 text-white font-medium text-sm hover:bg-white/10 min-h-[44px]"
                          >
                            {strings.askCopilot}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="mt-2">
                        <p className="text-lg font-semibold">No approved medication schedule yet.</p>
                        <p className="text-sm text-[#E5F1E8]/80 mt-1">
                          Upload your prescription so a licensed pharmacist can verify and activate your daily pack.
                        </p>
                        <button
                          type="button"
                          onClick={() => setTab('prescriptions')}
                          className="mt-4 px-5 py-2.5 rounded-lg bg-[#E5F1E8] text-[#123D35] font-semibold text-sm"
                        >
                          {strings.uploadRx}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Assigned Station */}
                <div className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#24332D]/65">{strings.assignedStation}</p>
                    {data?.station ? (
                      <>
                        <h3 className="text-xl font-bold text-[#123D35] mt-1">{data.station.name}</h3>
                        <p className="text-sm text-[#24332D]/75 mt-1">{data.station.address}</p>
                        <div className="mt-4 space-y-1.5 text-sm text-[#24332D]/80">
                          <p className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-[#123D35]" />
                            <span>{data.station.operatingHours}</span>
                          </p>
                          <p className="flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-[#123D35]" />
                            <span>{data.station.coverageRadiusKm} km coverage · {data.station.phone}</span>
                          </p>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-[#24332D]/75 mt-2">Choose your nearest 10 km hub to receive pre-sorted tablet packs.</p>
                    )}
                  </div>
                  <div className="flex gap-3 mt-5">
                    <button
                      type="button"
                      onClick={() => setTab('station')}
                      className="flex-1 py-2.5 px-4 rounded-lg bg-[#E5F1E8] text-[#123D35] font-semibold text-sm hover:bg-[#D4E8D9]"
                    >
                      Station & Pack
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('side-effects')}
                      className="flex-1 py-2.5 px-4 rounded-lg border border-[#C8DCCD] text-[#123D35] font-semibold text-sm hover:bg-[#F6F8F6]"
                    >
                      Report Symptom
                    </button>
                  </div>
                </div>
              </div>

              {/* Morning / Afternoon / Night Today + 7-day Chart */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#123D35]">Today&apos;s Medication Sections</h3>
                    <button type="button" onClick={() => setTab('medicines')} className="text-xs font-semibold text-[#123D35] underline">
                      View all
                    </button>
                  </div>
                  <div className="space-y-4">
                    {(['morning', 'afternoon', 'night'] as const).map((slot) => {
                      const meds = groupedSchedules[slot];
                      const SlotIcon = slot === 'morning' ? Sun : slot === 'afternoon' ? Sunset : Moon;
                      return (
                        <div key={slot} className="pb-4 border-b border-[#EEF2EF] last:border-0 last:pb-0">
                          <div className="flex items-center gap-2 text-sm font-semibold text-[#123D35] mb-2">
                            <SlotIcon className="w-4 h-4" />
                            <span>{strings[slot]}</span>
                            <span className="text-xs font-normal text-[#24332D]/60 tabular-nums">({meds.length})</span>
                          </div>
                          {meds.length === 0 ? (
                            <p className="text-xs text-[#24332D]/55 pl-6">No medicines scheduled for {slot}.</p>
                          ) : (
                            <div className="space-y-2 pl-6">
                              {meds.map((m) => (
                                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-sm py-2 px-3 rounded-lg bg-[#F6F8F6]">
                                  <div>
                                    <p className="font-semibold text-[#123D35]">{m.medicineName} {m.strength}</p>
                                    <p className="text-xs text-[#24332D]/70">{m.dosage} · {m.scheduledTime} · {m.todayStatus}</p>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => logDose(m.id, 'taken')}
                                      className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[34px] ${
                                        m.todayStatus === 'taken'
                                          ? 'bg-[#123D35] text-white'
                                          : 'bg-white border border-[#C8DCCD] text-[#123D35] hover:bg-[#E5F1E8]'
                                      }`}
                                    >
                                      {strings.taken}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => logDose(m.id, 'missed')}
                                      className={`px-3 py-1.5 text-xs font-semibold rounded-md min-h-[34px] ${
                                        m.todayStatus === 'missed'
                                          ? 'bg-red-700 text-white'
                                          : 'bg-white border border-[#DCE6DF] text-[#24332D]/75 hover:bg-red-50'
                                      }`}
                                    >
                                      {strings.missed}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h3 className="text-lg font-bold text-[#123D35] mb-1">7-Day Dose Adherence</h3>
                  <p className="text-xs text-[#24332D]/65 mb-4">Taken vs missed scheduled doses</p>
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data?.adherence.trend || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" />
                        <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#24332D' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#24332D' }} allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="taken" fill="#123D35" radius={[4, 4, 0, 0]} name="Taken" />
                        <Bar dataKey="delayed" fill="#D49A55" radius={[4, 4, 0, 0]} name="Delayed" />
                        <Bar dataKey="missed" fill="#C44536" radius={[4, 4, 0, 0]} name="Missed" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PRESCRIPTIONS TAB */}
          {tab === 'prescriptions' && (
            <div className="space-y-6">
              <form onSubmit={handleUploadRx} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                <h2 className="text-lg font-bold text-[#123D35] flex items-center gap-2">
                  <Upload className="w-5 h-5" />
                  <span>Upload a Prescription (Image or PDF)</span>
                </h2>
                <p className="text-sm text-[#24332D]/75 mt-1 mb-4">
                  AI extracts visible medication lines strictly as <strong>unverified information</strong>. You can correct any error before sending it to a licensed pharmacist for verification.
                </p>
                <div className="grid md:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Prescribing Doctor (Optional)</label>
                    <input
                      type="text"
                      value={doctorNameInput}
                      onChange={(e) => setDoctorNameInput(e.target.value)}
                      placeholder="e.g. Dr. Priya Nair"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Prescription File (JPG, PNG, WebP, PDF · max 3 MB)</label>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      required
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="w-full text-sm file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:bg-[#E5F1E8] file:text-[#123D35] file:font-semibold"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploading || !selectedFile}
                    className="py-2.5 px-5 rounded-lg bg-[#123D35] text-white font-semibold text-sm hover:bg-[#0B2A24] disabled:opacity-50 min-h-[44px]"
                  >
                    {uploading ? 'Uploading...' : 'Upload Prescription'}
                  </button>
                </div>
              </form>

              {editingRx && (
                <div className="surface-card bg-[#F5E6C8]/35 rounded-2xl border border-[#D49A55] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-[#123D35]">Review & Correct Unverified Extraction (#{editingRx.id})</h3>
                      <p className="text-xs text-[#24332D]/80 mt-0.5">
                        This draft is unverified until approved by a pharmacist. Edit any unreadable or missing fields below.
                      </p>
                    </div>
                    <button type="button" onClick={() => setEditingRx(null)} className="text-xs font-semibold text-[#123D35] underline">
                      Close
                    </button>
                  </div>
                  {editingRx.aiUnclearNotes && (
                    <p className="text-xs bg-white/80 p-3 rounded-lg border border-[#D49A55]/40 text-[#24332D]">
                      <strong>Extraction note:</strong> {editingRx.aiUnclearNotes}
                    </p>
                  )}
                  <div className="space-y-2 overflow-x-auto">
                    {editingRx.medications.map((m, idx) => (
                      <div key={idx} className="grid grid-cols-2 md:grid-cols-7 gap-2 bg-white p-3 rounded-lg border border-[#DCE6DF]">
                        <input
                          value={m.medicineName}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, medicineName: e.target.value };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Medicine"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded"
                        />
                        <input
                          value={m.strength}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, strength: e.target.value };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Strength"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded"
                        />
                        <input
                          type="number"
                          min={0}
                          value={m.morningQty}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, morningQty: Number(e.target.value) };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Morn"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded tabular-nums"
                          title="Morning tablets"
                        />
                        <input
                          type="number"
                          min={0}
                          value={m.afternoonQty}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, afternoonQty: Number(e.target.value) };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Aft"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded tabular-nums"
                          title="Afternoon tablets"
                        />
                        <input
                          type="number"
                          min={0}
                          value={m.nightQty}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, nightQty: Number(e.target.value) };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Night"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded tabular-nums"
                          title="Night tablets"
                        />
                        <input
                          type="number"
                          min={0}
                          value={m.durationDays}
                          onChange={(e) => {
                            const next = [...editingRx.medications];
                            next[idx] = { ...m, durationDays: Number(e.target.value) };
                            setEditingRx({ ...editingRx, medications: next });
                          }}
                          placeholder="Days"
                          className="px-2 py-1.5 text-xs border border-[#C8DCCD] rounded tabular-nums"
                          title="Duration in days"
                        />
                        <span className={`text-xs flex items-center justify-center font-medium ${m.unclearFlag ? 'text-amber-800' : 'text-[#123D35]'}`}>
                          {m.unclearFlag ? 'Check carefully' : 'Extracted'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleSaveAndSubmitRx(editingRx, false)}
                      className="px-4 py-2 rounded-lg border border-[#123D35] text-[#123D35] text-sm font-semibold bg-white"
                    >
                      Save Corrections
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveAndSubmitRx(editingRx, true)}
                      className="px-5 py-2 rounded-lg bg-[#123D35] text-white text-sm font-semibold hover:bg-[#0B2A24]"
                    >
                      Send to Pharmacist Verification
                    </button>
                  </div>
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-5">
                {prescriptions.map((rx) => {
                  const previewSrc = rx.fileDataBase64
                    ? `data:${rx.fileMimeType || 'image/jpeg'};base64,${rx.fileDataBase64}`
                    : rx.fileUrl;
                  return (
                    <div key={rx.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] overflow-hidden flex flex-col">
                      {previewSrc && rx.fileMimeType !== 'application/pdf' ? (
                        <img
                          src={previewSrc}
                          alt={`Prescription ${rx.id}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-44 object-cover border-b border-[#DCE6DF]"
                        />
                      ) : (
                        <div className="h-32 bg-[#E5F1E8]/60 flex items-center justify-center border-b border-[#DCE6DF] text-sm font-semibold text-[#123D35]">
                          PDF Document · {rx.fileOriginalName}
                        </div>
                      )}
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[#24332D]/70">
                            <span className="font-mono">Rx #{rx.id}</span>
                            <span className="font-semibold text-[#123D35] capitalize">
                              {rx.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <h3 className="font-bold text-[#123D35] mt-1">{rx.doctorName || 'Uploaded Prescription'}</h3>
                          <p className="text-xs text-[#24332D]/65 mt-0.5">{rx.prescriptionDate} · {rx.medications.length} medication(s)</p>
                          {rx.pharmacistNotes && (
                            <p className="text-xs bg-[#E5F1E8]/60 p-2.5 rounded-lg mt-3 text-[#123D35]">
                              <strong>Pharmacist note:</strong> {rx.pharmacistNotes}
                            </p>
                          )}
                          <ul className="mt-3 space-y-1 text-xs text-[#24332D]/85">
                            {rx.medications.map((m) => (
                              <li key={m.id} className="flex justify-between gap-2 border-b border-[#EEF2EF] py-1 last:border-0">
                                <span>{m.medicineName} {m.strength}</span>
                                <span className="font-mono tabular-nums">{m.morningQty}-{m.afternoonQty}-{m.nightQty} ({m.durationDays}d)</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {rx.status !== 'approved' && rx.fileDataBase64 && (
                            <button
                              type="button"
                              onClick={() => handleExtractRx(rx.id)}
                              disabled={extractingId === rx.id}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F5E6C8] text-[#123D35] hover:bg-[#EBD5A8]"
                            >
                              {extractingId === rx.id ? 'Extracting...' : 'Extract with AI OCR'}
                            </button>
                          )}
                          {rx.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => setEditingRx(rx)}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#C8DCCD] text-[#123D35] hover:bg-[#E5F1E8]"
                            >
                              Review / Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* MY MEDICINES TAB */}
          {tab === 'medicines' && (
            <div className="space-y-8">
              {(['morning', 'afternoon', 'night'] as const).map((slot) => {
                const meds = groupedSchedules[slot];
                const SlotIcon = slot === 'morning' ? Sun : slot === 'afternoon' ? Sunset : Moon;
                return (
                  <section key={slot}>
                    <h2 className="text-xl font-bold text-[#123D35] flex items-center gap-2 mb-4">
                      <SlotIcon className="w-5 h-5" />
                      <span>{strings[slot]}</span>
                    </h2>
                    {meds.length === 0 ? (
                      <p className="text-sm text-[#24332D]/60 bg-white rounded-xl border border-[#DCE6DF] p-5">
                        No approved medicines in the {slot} section.
                      </p>
                    ) : (
                      <div className="grid md:grid-cols-2 gap-4">
                        {meds.map((m) => (
                          <div key={m.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <h3 className="text-xl font-bold text-[#123D35]">
                                  {m.medicineName} {m.strength}
                                </h3>
                                <p className="text-sm text-[#24332D]/75 mt-1">
                                  {m.dosage} · {m.scheduledTime} · {m.foodTiming.replace('_', ' ')}
                                </p>
                              </div>
                              <span className="text-xs font-semibold text-[#123D35] capitalize">
                                {m.todayStatus}
                              </span>
                            </div>
                            <p className="text-sm text-[#24332D]/85 bg-[#F6F8F6] p-3 rounded-lg">
                              {m.instructions}
                            </p>

                            {medExplanations[m.id] && (
                              <div className="p-3.5 rounded-lg bg-[#E5F1E8]/80 text-sm text-[#123D35] space-y-2">
                                <p className="text-xs font-semibold">Simple explanation ({LANG_LABELS[language]})</p>
                                <p>{medExplanations[m.id]}</p>
                                <button
                                  type="button"
                                  onClick={() => stopSpeaking()}
                                  className="text-xs font-semibold underline flex items-center gap-1"
                                >
                                  <VolumeX className="w-3.5 h-3.5" />
                                  <span>{strings.stopVoice}</span>
                                </button>
                              </div>
                            )}

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => logDose(m.id, 'taken')}
                                className="px-4 py-2.5 rounded-lg bg-[#123D35] text-white text-sm font-semibold hover:bg-[#0B2A24] min-h-[42px]"
                              >
                                {strings.markTaken}
                              </button>
                              <button
                                type="button"
                                onClick={() => logDose(m.id, 'delayed')}
                                className="px-4 py-2.5 rounded-lg border border-[#D49A55] text-[#123D35] text-sm font-semibold hover:bg-[#F5E6C8]/50 min-h-[42px]"
                              >
                                {strings.markDelayed}
                              </button>
                              <button
                                type="button"
                                onClick={() => logDose(m.id, 'missed')}
                                className="px-4 py-2.5 rounded-lg border border-[#DCE6DF] text-[#24332D]/80 text-sm font-semibold hover:bg-red-50 min-h-[42px]"
                              >
                                {strings.markMissed}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExplainMed(m)}
                                disabled={explainingMedId === m.id}
                                className="px-4 py-2.5 rounded-lg bg-[#E5F1E8] text-[#123D35] text-sm font-semibold hover:bg-[#D4E8D9] flex items-center gap-1.5 min-h-[42px]"
                              >
                                <Volume2 className="w-4 h-4" />
                                <span>{explainingMedId === m.id ? 'Loading...' : 'Explain & Listen'}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}

              {/* Refill Tracking */}
              <section className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                <h2 className="text-lg font-bold text-[#123D35] mb-4 flex items-center gap-2">
                  <RefreshCw className="w-5 h-5" />
                  <span>Medication Refill Tracking</span>
                </h2>
                <div className="space-y-3">
                  {(data?.refills || []).map((rf) => (
                    <div key={rf.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#F6F8F6]">
                      <div>
                        <p className="font-semibold text-[#123D35]">{rf.medicineSummary}</p>
                        <p className="text-xs text-[#24332D]/70 mt-1 tabular-nums">
                          Estimated run-out: {rf.estimatedRunOutDate} · {rf.quantityDispensed} tablets dispensed · Status: {rf.status.replace('_', ' ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={rf.status === 'requested' || rf.status === 'ready' || rf.status === 'collected'}
                        onClick={async () => {
                          const res = await apiFetch(`/api/refills/${rf.id}/request`, { method: 'POST', body: JSON.stringify({}) });
                          if (res.ok) {
                            showToast('ok', 'Refill request sent to your dispensing station.');
                            await loadAll();
                          }
                        }}
                        className="px-4 py-2 rounded-lg bg-[#123D35] text-white text-xs font-semibold disabled:opacity-45 shrink-0"
                      >
                        {rf.status === 'requested' ? 'Requested' : strings.refillRequest}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* REMINDERS TAB */}
          {tab === 'reminders' && (
            <div className="space-y-5">
              <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#123D35]">Voice & Browser Alerts</h2>
                  <p className="text-sm text-[#24332D]/75 mt-0.5">
                    Enable browser notifications and hear reminders in {LANG_LABELS[language]}.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if ('Notification' in window) {
                        const perm = await Notification.requestPermission();
                        showToast('ok', `Browser notification permission: ${perm}`);
                      } else {
                        showToast('err', 'Browser notifications are not supported here.');
                      }
                    }}
                    className="px-4 py-2 rounded-lg border border-[#C8DCCD] text-sm font-semibold text-[#123D35]"
                  >
                    Enable Browser Alerts
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      speakText(
                        strings.voiceReminderTemplate('Metformin 500 mg', '1 tablet', 'morning', 'after_food'),
                        language,
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-[#123D35] text-white text-sm font-semibold flex items-center gap-2"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Test Voice Reminder</span>
                  </button>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {(data?.reminders || []).map((rem) => {
                  const sc = data?.schedules.find((s) => s.id === rem.scheduleId);
                  return (
                    <div key={rem.id} className="surface-card bg-white rounded-xl border border-[#DCE6DF] p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#123D35]">{sc ? `${sc.medicineName} ${sc.strength}` : 'Daily Medicine'}</p>
                          <p className="text-xs text-[#24332D]/65 font-mono tabular-nums">{rem.reminderTime} · {LANG_LABELS[rem.language]}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/reminders/${rem.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ enabled: !rem.enabled }),
                            });
                            await loadAll();
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            rem.enabled ? 'bg-[#123D35] text-white' : 'bg-[#EEF2EF] text-[#24332D]'
                          }`}
                        >
                          {rem.enabled ? 'On' : 'Off'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              strings.voiceReminderTemplate(
                                sc?.medicineName || 'your medicine',
                                sc?.dosage || '1 tablet',
                                sc?.timeSlot || 'scheduled',
                                sc?.foodTiming || 'after_food',
                              ),
                              rem.language || language,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#E5F1E8] text-[#123D35] text-xs font-semibold flex items-center gap-1"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Play Voice</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/reminders/${rem.id}/ack`, { method: 'POST' });
                            showToast('ok', 'Reminder acknowledged.');
                            await loadAll();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#C8DCCD] text-[#123D35] text-xs font-semibold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Acknowledge</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI CARE COPILOT TAB */}
          {tab === 'copilot' && (
            <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] flex flex-col h-[calc(100vh-230px)] min-h-[500px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#DCE6DF] flex flex-wrap items-center justify-between gap-3 bg-[#E5F1E8]/45">
                <div>
                  <h2 className="font-bold text-[#123D35]">MediBridge Care Copilot</h2>
                  <p className="text-xs text-[#24332D]/75">
                    Explains your pharmacist-approved medicines only. Never prescribes, diagnoses, or changes doses.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-white rounded-lg border border-[#DCE6DF]">
                  {(['en', 'hi', 'gu'] as LangCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`px-3 py-1 text-xs font-semibold rounded-md ${
                        language === code ? 'bg-[#123D35] text-white' : 'text-[#24332D]/75 hover:bg-[#F6F8F6]'
                      }`}
                    >
                      {LANG_LABELS[code]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {chatHistory.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm space-y-2 ${
                        msg.role === 'user'
                          ? 'bg-[#123D35] text-white'
                          : 'bg-[#F6F8F6] text-[#24332D] border border-[#DCE6DF]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      {msg.safetyWarning && (
                        <p className="text-xs p-2 rounded-lg bg-[#F5E6C8] text-[#123D35] font-medium">
                          {msg.safetyWarning}
                        </p>
                      )}
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => speakText(msg.content, (msg.language as LangCode) || language)}
                          className="text-xs font-semibold text-[#123D35] flex items-center gap-1 hover:underline"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{strings.listenVoice}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {chatLoading && (
                  <div className="text-xs text-[#24332D]/60 px-2">Preparing safe answer in {LANG_LABELS[language]}...</div>
                )}
              </div>

              <div className="p-4 border-t border-[#DCE6DF] bg-white">
                <div className="flex flex-wrap gap-2 mb-3">
                  {[
                    'When should I take my evening medicine?',
                    'Explain my morning tablets in simple words.',
                    'When is my next refill due?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setChatInput(prompt)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-[#E5F1E8]/70 text-[#123D35] hover:bg-[#E5F1E8]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleChatSend} className="flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={`Ask about your medicines in ${LANG_LABELS[language]}...`}
                    className="flex-1 px-4 py-3 rounded-xl border border-[#C8DCCD] text-sm focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                  />
                  <button
                    type="submit"
                    disabled={chatLoading || !chatInput.trim()}
                    className="px-5 py-3 rounded-xl bg-[#123D35] text-white font-semibold text-sm flex items-center gap-2 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* DISPENSING STATION TAB */}
          {tab === 'station' && (
            <div className="space-y-6">
              <StationMap
                stations={stations}
                selectedStationId={data?.station?.id ?? null}
                onSelectStation={handleAssignStation}
                heightClass="h-[420px]"
              />
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {stations.map((st) => {
                  const selected = data?.station?.id === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`surface-card bg-white rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                        selected ? 'border-[#123D35]' : 'border-[#DCE6DF]'
                      }`}
                    >
                      <div>
                        <p className="text-xs text-[#24332D]/65 font-mono">
                          {st.code} · {st.coverageRadiusKm} km coverage
                          {st.distanceKm !== undefined ? ` · ${st.distanceKm} km away` : ''}
                        </p>
                        <h3 className="text-lg font-bold text-[#123D35] mt-1">{st.name}</h3>
                        <p className="text-sm text-[#24332D]/75 mt-1">{st.address}</p>
                        <p className="text-xs text-[#24332D]/70 mt-2">{st.operatingHours} · {st.phone} · {st.status}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAssignStation(st)}
                        className={`w-full py-2 rounded-lg text-sm font-semibold ${
                          selected
                            ? 'bg-[#E5F1E8] text-[#123D35]'
                            : 'bg-[#123D35] text-white hover:bg-[#0B2A24]'
                        }`}
                      >
                        {selected ? 'Selected Station' : 'Select This Station'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {(data?.packs || []).length > 0 && (
                <div className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6">
                  <h3 className="text-lg font-bold text-[#123D35] mb-3">Your Pre-Sorted Medication Packs</h3>
                  <div className="space-y-3">
                    {data!.packs.map((pk) => (
                      <div key={pk.id} className="p-4 rounded-xl bg-[#F6F8F6] flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-[#123D35] font-mono">{pk.packCode}</p>
                          <p className="text-xs text-[#24332D]/75 mt-0.5 tabular-nums">
                            {pk.daysSupply}-day pack ({pk.startDate} to {pk.endDate}) · Morning {pk.totalMorningTablets} / Afternoon {pk.totalAfternoonTablets} / Night {pk.totalNightTablets} tablets
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-[#123D35] capitalize">
                          {pk.workflowStatus.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SIDE EFFECTS TAB */}
          {tab === 'side-effects' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form onSubmit={handleReportSideEffect} className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#123D35]">Report a Symptom or Side Effect</h2>
                <p className="text-xs text-[#24332D]/75">
                  Concerning symptoms (chest pain, breathing difficulty, fainting, severe swelling) are immediately escalated to a doctor. For emergencies, call <strong>108 / 112</strong>.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Related Medicine (Optional)</label>
                  <input
                    value={seMed}
                    onChange={(e) => setSeMed(e.target.value)}
                    placeholder="e.g. Metformin 500 mg"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Symptom Title</label>
                  <input
                    required
                    value={seTitle}
                    onChange={(e) => setSeTitle(e.target.value)}
                    placeholder="e.g. Dizziness or nausea"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">How Severe?</label>
                  <select
                    value={seSeverity}
                    onChange={(e) => setSeSeverity(e.target.value as 'mild' | 'moderate' | 'severe')}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm bg-white"
                  >
                    <option value="mild">Mild</option>
                    <option value="moderate">Moderate</option>
                    <option value="severe">Severe</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Describe What You Feel</label>
                  <textarea
                    required
                    rows={4}
                    value={seDesc}
                    onChange={(e) => setSeDesc(e.target.value)}
                    placeholder="Tell us when it started and how it feels..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={seSubmitting}
                  className="w-full py-3 rounded-lg bg-[#123D35] text-white font-semibold text-sm hover:bg-[#0B2A24] disabled:opacity-60"
                >
                  {seSubmitting ? 'Evaluating & Sending...' : 'Submit Report for Doctor Review'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-lg font-bold text-[#123D35]">Your Symptom Reports</h2>
                {sideEffects.length === 0 ? (
                  <p className="text-sm text-[#24332D]/60 bg-white rounded-xl border border-[#DCE6DF] p-6">
                    No side effects reported yet.
                  </p>
                ) : (
                  sideEffects.map((rep) => (
                    <div
                      key={rep.id}
                      className={`surface-card rounded-2xl border p-5 space-y-2 ${
                        rep.isRedFlag ? 'bg-red-50/70 border-red-300' : 'bg-white border-[#DCE6DF]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#123D35] capitalize">
                          {rep.severity} · {rep.status.replace('_', ' ')}
                        </span>
                        {rep.isRedFlag && (
                          <span className="font-bold text-red-800">Escalated Red Flag</span>
                        )}
                      </div>
                      <h3 className="font-bold text-[#123D35]">{rep.symptomTitle}</h3>
                      <p className="text-sm text-[#24332D]/85">{rep.description}</p>
                      {rep.aiEmergencyGuidance && (
                        <p className="text-xs bg-white/80 p-3 rounded-lg border border-[#D49A55]/40 text-[#24332D]">
                          <strong>Safety guidance:</strong> {rep.aiEmergencyGuidance}
                        </p>
                      )}
                      {rep.doctorResponse && (
                        <div className="p-3 rounded-lg bg-[#E5F1E8] text-sm text-[#123D35]">
                          <strong>Doctor response:</strong> {rep.doctorResponse}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* FAMILY & CONSENT TAB */}
          {tab === 'family' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/caregiver-links', {
                    method: 'POST',
                    body: JSON.stringify({
                      caregiverEmail: cgEmail,
                      relationship: cgRel,
                      canViewSchedule: true,
                      canViewAdherence: true,
                      canReceiveMissedDoseAlerts: true,
                      canViewRefills: true,
                    }),
                  });
                  const json = await res.json();
                  if (!res.ok) showToast('err', json.error || 'Could not link caregiver.');
                  else {
                    showToast('ok', 'Caregiver linked with your consent.');
                    await loadAll();
                  }
                }}
                className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4 h-fit"
              >
                <h2 className="text-lg font-bold text-[#123D35]">Link a Family Caregiver</h2>
                <p className="text-xs text-[#24332D]/75">
                  Caregivers can only see information you authorize. You can turn off any permission or revoke access anytime.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Caregiver Email</label>
                  <input
                    type="email"
                    required
                    value={cgEmail}
                    onChange={(e) => setCgEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Relationship</label>
                  <input
                    required
                    value={cgRel}
                    onChange={(e) => setCgRel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                  />
                </div>
                <button type="submit" className="w-full py-2.5 rounded-lg bg-[#123D35] text-white font-semibold text-sm">
                  Grant Consent & Link
                </button>
              </form>

              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-lg font-bold text-[#123D35]">Active Caregiver Consent Controls</h2>
                {(data?.caregiverLinks || []).map((lk) => (
                  <div key={lk.id} className="surface-card bg-white rounded-2xl border border-[#DCE6DF] p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#123D35]">{lk.caregiverName}</p>
                        <p className="text-xs text-[#24332D]/70">{lk.relationship} · {lk.caregiverEmail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/caregiver-links/${lk.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              consentStatus: lk.consentStatus === 'approved' ? 'revoked' : 'approved',
                            }),
                          });
                          await loadAll();
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          lk.consentStatus === 'approved'
                            ? 'bg-red-50 text-red-800 border border-red-200'
                            : 'bg-[#123D35] text-white'
                        }`}
                      >
                        {lk.consentStatus === 'approved' ? 'Revoke Access' : 'Restore Access'}
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5 text-sm">
                      {[
                        { key: 'canViewSchedule', label: 'View medication schedule' },
                        { key: 'canViewAdherence', label: 'View adherence summary' },
                        { key: 'canReceiveMissedDoseAlerts', label: 'Missed-dose alerts' },
                        { key: 'canViewRefills', label: 'View refill dates' },
                      ].map((perm) => {
                        const checked = Boolean(lk[perm.key as keyof typeof lk]);
                        return (
                          <label key={perm.key} className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#F6F8F6] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={async (e) => {
                                await apiFetch(`/api/caregiver-links/${lk.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ [perm.key]: e.target.checked }),
                                });
                                await loadAll();
                              }}
                              className="w-4 h-4 accent-[#123D35]"
                            />
                            <span className="text-xs font-medium">{perm.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PROFILE & ACCESSIBILITY TAB */}
          {tab === 'profile' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/auth/profile', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      fullName: profName,
                      phone: profPhone,
                      village: profVillage,
                      emergencyContactName: profEmergName,
                      emergencyContactPhone: profEmergPhone,
                      allergies: profAllergies,
                      preferredLanguage: language,
                    }),
                  });
                  if (res.ok) {
                    showToast('ok', 'Profile saved.');
                    await refreshMe();
                    await loadAll();
                  }
                }}
                className="lg:col-span-7 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-4"
              >
                <h2 className="text-lg font-bold text-[#123D35]">Personal & Emergency Details</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Full Name</label>
                    <input value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Phone</label>
                    <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Village / Town</label>
                    <input value={profVillage} onChange={(e) => setProfVillage(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Known Allergies</label>
                    <input value={profAllergies} onChange={(e) => setProfAllergies(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Emergency Contact Name</label>
                    <input value={profEmergName} onChange={(e) => setProfEmergName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#123D35] mb-1">Emergency Contact Phone</label>
                    <input value={profEmergPhone} onChange={(e) => setProfEmergPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm" />
                  </div>
                </div>
                <button type="submit" className="px-5 py-2.5 rounded-lg bg-[#123D35] text-white font-semibold text-sm">
                  Save Profile
                </button>
              </form>

              <div className="lg:col-span-5 surface-card bg-white rounded-2xl border border-[#DCE6DF] p-6 space-y-5 h-fit">
                <h2 className="text-lg font-bold text-[#123D35]">Accessibility Preferences</h2>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-2">Preferred Language</label>
                  <div className="flex gap-2">
                    {(['en', 'hi', 'gu'] as LangCode[]).map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLanguage(code)}
                        className={`flex-1 py-2.5 rounded-lg border text-sm font-semibold ${
                          language === code
                            ? 'bg-[#123D35] text-white border-[#123D35]'
                            : 'bg-white text-[#123D35] border-[#C8DCCD]'
                        }`}
                      >
                        {LANG_LABELS[code]}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#F6F8F6] cursor-pointer">
                  <span className="text-sm font-semibold text-[#123D35]">Large Text Mode</span>
                  <input type="checkbox" checked={largeText} onChange={(e) => setLargeText(e.target.checked)} className="w-5 h-5 accent-[#123D35]" />
                </label>
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#F6F8F6] cursor-pointer">
                  <span className="text-sm font-semibold text-[#123D35]">High Contrast Mode</span>
                  <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} className="w-5 h-5 accent-[#123D35]" />
                </label>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
