import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { DispensingStation } from '../lib/types.ts';
import { StationMap } from './StationMap.tsx';
import type { LangCode } from '../lib/i18n.ts';

const DEMO_ACCOUNTS = [
  {
    role: 'Patient',
    email: 'meera.patel@demo.medibridge',
    name: 'Meera Patel (Demo)',
    detail: 'Gujarati/English · Verified pack ready',
  },
  {
    role: 'Pharmacist',
    email: 'kiran.pharmacist@demo.medibridge',
    name: 'Kiran Mehta, B.Pharm (Demo)',
    detail: 'Anand Central · Rx queue & pack labels',
  },
  {
    role: 'Caregiver',
    email: 'anita.family@demo.medibridge',
    name: 'Anita Patel (Demo)',
    detail: 'Consent-based alerts & adherence',
  },
  {
    role: 'Doctor',
    email: 'dr.priya@demo.medibridge',
    name: 'Dr. Priya Nair (Demo)',
    detail: 'Escalations & adherence summaries',
  },
  {
    role: 'Admin',
    email: 'admin@demo.medibridge',
    name: 'Vikram Joshi (Demo Admin)',
    detail: '10 km map, users & audit logs',
  },
];

export function AuthScreen() {
  const { loginWithEmail, registerWithEmail, loginWithGoogleAccount } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('meera.patel@demo.medibridge');
  const [password, setPassword] = useState('DemoCare2026!');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'patient' | 'pharmacist' | 'caregiver' | 'doctor'>('patient');
  const [preferredLanguage, setPreferredLanguage] = useState<LangCode>('en');
  const [village, setVillage] = useState('');
  const [age, setAge] = useState('62');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stations, setStations] = useState<DispensingStation[]>([]);

  useEffect(() => {
    fetch('/api/stations')
      .then((r) => r.json())
      .then((d) => setStations(d.stations || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail({
          fullName,
          email,
          password,
          role,
          preferredLanguage,
          village,
          age: parseInt(age, 10) || undefined,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoClick = async (demoEmail: string) => {
    setError('');
    setEmail(demoEmail);
    setPassword('DemoCare2026!');
    setMode('login');
    setSubmitting(true);
    try {
      await loginWithEmail(demoEmail, 'DemoCare2026!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in to demo account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setSubmitting(true);
    try {
      await loginWithGoogleAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F6] text-[#24332D]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#DCE6DF]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="font-display text-lg font-bold tracking-tight text-[#123D35] whitespace-nowrap shrink-0">
            MediBridge
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#24332D]/80">
            <a href="#how-it-works" className="hover:text-[#123D35] transition-colors whitespace-nowrap shrink-0">How It Works</a>
            <a href="#network" className="hover:text-[#123D35] transition-colors whitespace-nowrap shrink-0">10 km Network</a>
            <a href="#demo-access" className="hover:text-[#123D35] transition-colors whitespace-nowrap shrink-0">Demo Roles</a>
            <a href="#safety" className="hover:text-[#123D35] transition-colors whitespace-nowrap shrink-0">Safety</a>
          </nav>
          <a
            href="#auth-panel"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#123D35] rounded-lg hover:bg-[#0B2A24] transition-colors whitespace-nowrap shrink-0"
          >
            Sign In
          </a>
        </div>
      </header>

      {/* Hero Split */}
      <section id="top" className="max-w-[1440px] mx-auto px-6 lg:px-10 py-10 lg:py-14">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between gap-8">
            <div>
              <h1 className="font-display text-[clamp(2.25rem,3.8vw,3.45rem)] leading-[1.08] font-bold tracking-tight text-[#123D35] max-w-2xl">
                Safe daily medicines within 10 km, guided by people and AI.
              </h1>
              <p className="mt-4 text-base lg:text-lg text-[#24332D]/80 max-w-xl leading-relaxed">
                Patients bring prescriptions to local dispensing stations for pharmacist-verified Morning, Afternoon, and Night tablet packs—supported by a Gujarati, Hindi, and English Care Copilot and connected directly to family caregivers and doctors.
              </p>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#DCE6DF] bg-[#123D35] min-h-[260px] flex-1">
              <img
                src="/src/assets/images/hero_dispensing_station_1798049510806.jpg"
                alt="Pharmacist handing a pre-sorted daily medication pack to an older patient at a sunlit rural dispensing station"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B2A24]/85 via-[#0B2A24]/25 to-transparent flex items-end p-6">
                <div className="text-white">
                  <p className="font-semibold text-base">Local Dispensing Stations · Every 10 km</p>
                  <p className="text-sm text-[#E5F1E8]/90 mt-1">
                    Every tablet pack is pharmacist-checked before handover and linked to continuous family and physician follow-up.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Auth Card */}
          <div id="auth-panel" className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE6DF] p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1 p-1 bg-[#E5F1E8]/70 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors ${
                    mode === 'login' ? 'bg-white text-[#123D35] shadow-sm' : 'text-[#24332D]/70 hover:text-[#123D35]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className={`flex-1 py-2 text-sm font-semibold rounded-md transition-colors ${
                    mode === 'register' ? 'bg-white text-[#123D35] shadow-sm' : 'text-[#24332D]/70 hover:text-[#123D35]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#123D35] mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Sureshbhai Patel"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#123D35] mb-1">Role</label>
                        <select
                          value={role}
                          onChange={(e) => setRole(e.target.value as typeof role)}
                          className="w-full px-3 py-2.5 rounded-lg border border-[#C8DCCD] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                        >
                          <option value="patient">Patient</option>
                          <option value="caregiver">Caregiver / Family</option>
                          <option value="pharmacist">Pharmacist</option>
                          <option value="doctor">Doctor</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#123D35] mb-1">Language</label>
                        <select
                          value={preferredLanguage}
                          onChange={(e) => setPreferredLanguage(e.target.value as LangCode)}
                          className="w-full px-3 py-2.5 rounded-lg border border-[#C8DCCD] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                        >
                          <option value="en">English</option>
                          <option value="hi">हिन्दी</option>
                          <option value="gu">ગુજરાતી</option>
                        </select>
                      </div>
                    </div>
                    {role === 'patient' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#123D35] mb-1">Age</label>
                          <input
                            type="number"
                            value={age}
                            onChange={(e) => setAge(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#123D35] mb-1">Village / Town</label>
                          <input
                            type="text"
                            value={village}
                            onChange={(e) => setVillage(e.target.value)}
                            placeholder="e.g. Lambhvel"
                            className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#123D35] mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#C8DCCD] text-sm focus:outline-none focus:ring-2 focus:ring-[#123D35]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-lg bg-[#123D35] text-white font-semibold text-sm hover:bg-[#0B2A24] transition-colors disabled:opacity-60 min-h-[46px]"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In to Dashboard'
                      : 'Create Account & Continue'}
                </button>
              </form>

              <div className="my-4 flex items-center gap-3 text-xs text-[#24332D]/50">
                <div className="h-px flex-1 bg-[#DCE6DF]" />
                <span>or</span>
                <div className="h-px flex-1 bg-[#DCE6DF]" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg border border-[#C8DCCD] bg-white text-[#123D35] font-semibold text-sm hover:bg-[#E5F1E8]/60 transition-colors min-h-[44px]"
              >
                Continue with Google
              </button>
            </div>

            <div className="mt-6 pt-5 border-t border-[#DCE6DF]">
              <p className="text-xs font-semibold text-[#123D35] mb-1">
                One-Click Demo Role Access (Password: <span className="font-mono">DemoCare2026!</span>)
              </p>
              <p className="text-[11px] text-[#24332D]/65 mb-3">
                All demo accounts use clearly labeled fictional patient and clinic data.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => handleDemoClick(acc.email)}
                    disabled={submitting}
                    className="text-left px-3 py-2 rounded-lg border border-[#DCE6DF] bg-[#F6F8F6] hover:bg-[#E5F1E8] hover:border-[#123D35]/40 transition-colors"
                  >
                    <p className="text-xs font-bold text-[#123D35]">{acc.role}</p>
                    <p className="text-[11px] text-[#24332D]/70 truncate">{acc.detail}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Connected Ecosystem Strip */}
      <section id="how-it-works" className="bg-white border-y border-[#DCE6DF]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-14">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <img
                src="/src/assets/images/medication_pack_flatlay_1798049511010.jpg"
                alt="Pre-sorted Morning, Afternoon, and Night medication pouch packs"
                referrerPolicy="no-referrer"
                className="w-full rounded-2xl border border-[#DCE6DF] object-cover aspect-[4/3]"
              />
            </div>
            <div className="lg:col-span-7 space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#123D35]">
                  Three connected layers from prescription to recovery
                </h2>
                <p className="mt-2 text-[#24332D]/75 max-w-2xl">
                  Built specifically for rural families and elderly patients so physical medication access, language understanding, and medical supervision work together.
                </p>
              </div>
              <div className="grid sm:grid-cols-3 gap-6 pt-2">
                <div>
                  <MapPin className="w-5 h-5 text-[#123D35] mb-2" />
                  <h3 className="font-semibold text-[#123D35]">01. 10 km Dispensing Hubs</h3>
                  <p className="text-sm text-[#24332D]/75 mt-1">
                    Pharmacist-verified pre-sorted packs clearly divided into Morning, Afternoon, and Night pouches with printable labels.
                  </p>
                </div>
                <div>
                  <Sparkles className="w-5 h-5 text-[#123D35] mb-2" />
                  <h3 className="font-semibold text-[#123D35]">02. Multilingual Care Copilot</h3>
                  <p className="text-sm text-[#24332D]/75 mt-1">
                    Voice reminders and simple explanations in Gujarati, Hindi, and English based strictly on pharmacist-approved instructions.
                  </p>
                </div>
                <div>
                  <Users className="w-5 h-5 text-[#123D35] mb-2" />
                  <h3 className="font-semibold text-[#123D35]">03. Family & Doctor Loop</h3>
                  <p className="text-sm text-[#24332D]/75 mt-1">
                    Consent-based caregiver missed-dose alerts, doctor adherence summaries, and red-flag symptom escalation to clinicians.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Network Map Preview */}
      <section id="network" className="max-w-[1440px] mx-auto px-6 lg:px-10 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#123D35]">
              10 km dispensing station network
            </h2>
            <p className="text-sm text-[#24332D]/75 mt-1">
              Fictional demonstration hub coordinates spaced across Anand district, Gujarat with 10 km service coverage rings.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#123D35]">
            {stations.length} Active Demo Hubs
          </span>
        </div>
        <StationMap stations={stations} heightClass="h-[380px]" />
      </section>

      {/* Demo Roles Directory & Safety */}
      <section id="demo-access" className="bg-[#E5F1E8]/60 border-t border-[#DCE6DF]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 py-12">
          <div id="safety" className="grid md:grid-cols-2 gap-8 items-start">
            <div>
              <h2 className="text-xl font-bold text-[#123D35] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5" />
                <span>Human-in-the-loop safety commitments</span>
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-[#24332D]/80">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#123D35] shrink-0 mt-0.5" />
                  <span>AI never independently prescribes, changes doses, diagnoses conditions, or approves schedules.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#123D35] shrink-0 mt-0.5" />
                  <span>Pharmacists must confirm a 4-point checklist before approving a prescription or marking any medication pack ready.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#123D35] shrink-0 mt-0.5" />
                  <span>Caregivers see only information explicitly authorized by the patient via granular consent settings.</span>
                </li>
              </ul>
            </div>
            <div className="bg-white rounded-xl border border-[#DCE6DF] p-5">
              <p className="text-sm font-semibold text-[#123D35] mb-3">Demonstration Credentials</p>
              <div className="space-y-2 text-xs">
                {DEMO_ACCOUNTS.map((a) => (
                  <div key={a.email} className="flex items-center justify-between gap-3 py-1.5 border-b border-[#EEF2EF] last:border-0">
                    <span className="font-semibold text-[#123D35]">{a.role}</span>
                    <span className="font-mono text-[#24332D]/80 truncate">{a.email}</span>
                    <button
                      type="button"
                      onClick={() => handleDemoClick(a.email)}
                      className="text-xs font-semibold text-[#123D35] underline shrink-0"
                    >
                      Launch
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-[#24332D]/60">
                Demo password for all 5 fictional accounts: <span className="font-mono font-semibold">DemoCare2026!</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-white border-t border-[#DCE6DF] py-6">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#24332D]/65">
          <span>MediBridge · Hybrid Rural Healthcare Platform Prototype</span>
          <span>Demonstration data only. Not a clinically validated or certified dispensing system.</span>
        </div>
      </footer>
    </div>
  );
}
