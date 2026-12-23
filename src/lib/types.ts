export type UserRole = 'patient' | 'pharmacist' | 'caregiver' | 'doctor' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string;
  avatarUrl: string;
  preferredLanguage: 'en' | 'hi' | 'gu';
  isDemo: boolean;
}

export interface DispensingStation {
  id: number;
  code: string;
  name: string;
  address: string;
  village: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  coverageRadiusKm: number;
  phone: string;
  operatingHours: string;
  status: string;
  capacityPacksPerDay: number;
  distanceKm?: number;
  isDemo?: boolean;
}

export interface MedicationScheduleItem {
  id: number;
  patientId: number;
  prescriptionId: number | null;
  medicineName: string;
  strength: string;
  dosage: string;
  timeSlot: 'morning' | 'afternoon' | 'night';
  scheduledTime: string;
  foodTiming: string;
  instructions: string;
  startDate: string;
  endDate: string;
  active: boolean;
  todayStatus?: 'taken' | 'missed' | 'delayed' | 'upcoming';
}

export interface PrescriptionRecord {
  id: number;
  patientId: number;
  patientName?: string;
  stationId: number | null;
  stationName?: string;
  doctorName: string;
  prescriptionDate: string;
  fileUrl: string;
  fileMimeType: string;
  fileOriginalName: string;
  fileDataBase64?: string | null;
  status: string;
  aiUnclearNotes: string;
  pharmacistNotes: string;
  verifiedAt: string | null;
  createdAt: string;
  medications: Array<{
    id: number;
    medicineName: string;
    genericName: string;
    strength: string;
    form: string;
    dosage: string;
    frequencyCode: string;
    morningQty: number;
    afternoonQty: number;
    nightQty: number;
    durationDays: number;
    totalQuantity: number;
    foodTiming: string;
    purposeSimple: string;
    instructionsVerified: string;
    unclearFlag: boolean;
    isVerified: boolean;
  }>;
}

export interface MedicationPackRecord {
  id: number;
  packCode: string;
  prescriptionId: number;
  patientId: number;
  patientName?: string;
  stationId: number | null;
  stationName?: string;
  workflowStatus: string;
  daysSupply: number;
  startDate: string;
  endDate: string;
  totalMorningTablets: number;
  totalAfternoonTablets: number;
  totalNightTablets: number;
  checkIdentity: boolean;
  checkCount: boolean;
  checkLabels: boolean;
  checkExpiry: boolean;
  verifiedAt: string | null;
  dispensedAt: string | null;
  notes: string;
  items?: Array<{
    id: number;
    dayNumber: number;
    packDate: string;
    timeSlot: string;
    medicineName: string;
    strength: string;
    quantity: number;
    instructions: string;
  }>;
}
