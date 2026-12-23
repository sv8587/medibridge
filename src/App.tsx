import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { PatientPortal } from './components/PatientPortal.tsx';
import { PharmacistPortal } from './components/PharmacistPortal.tsx';
import { CaregiverPortal } from './components/CaregiverPortal.tsx';
import { DoctorPortal } from './components/DoctorPortal.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';

function RoleRouter() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8F6] text-[#123D35]">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold">MediBridge</p>
          <p className="text-sm text-[#24332D]/70">Loading workspace...</p>
        </div>
      </div>
    );
  }
  if (!user) return <AuthScreen />;
  switch (user.role) {
    case 'pharmacist':
      return <PharmacistPortal />;
    case 'caregiver':
      return <CaregiverPortal />;
    case 'doctor':
      return <DoctorPortal />;
    case 'admin':
      return <AdminPortal />;
    default:
      return <PatientPortal />;
  }
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <AuthProvider>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <RoleRouter />
    </AuthProvider>
  );
}
