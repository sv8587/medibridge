import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiChatMessages,
  auditLogs,
  caregiverLinks,
  dispensingStations,
  doctorNotes,
  doctorProfiles,
  doseAdherenceLogs,
  doseReminders,
  medicationPacks,
  medicationSchedules,
  notifications,
  packItems,
  patientProfiles,
  pharmacistProfiles,
  pharmacistVerifications,
  prescriptionMedications,
  prescriptions,
  refillRecords,
  sideEffectReports,
  stationInventory,
  symptomEscalations,
  users,
} from '../db/schema.ts';
import { hashPassword } from '../lib/security.ts';

function dateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

export const DEMO_PASSWORD = 'DemoCare2026!';

export async function ensureDemoDataSeeded(): Promise<{ seeded: boolean; message: string }> {
  const existingUsers = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  const existingStations = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dispensingStations);

  if ((existingStations[0]?.count ?? 0) > 0 && (existingUsers[0]?.count ?? 0) >= 6) {
    return { seeded: false, message: 'Demo data already present.' };
  }

  const demoPasswordHash = hashPassword(DEMO_PASSWORD);

  // 1. Dispensing Stations (~10 km spaced hub network around Anand district, Gujarat - Fictional Demo Data)
  const stationSeed = [
    {
      code: 'GS-AND-01',
      name: 'Anand Central Gram Kendra',
      address: 'Near Primary Health Road, Vallabh Vidyanagar Rd',
      village: 'Anand',
      district: 'Anand',
      state: 'Gujarat',
      pincode: '388001',
      latitude: 22.5645,
      longitude: 72.9289,
      coverageRadiusKm: 10,
      phone: '+91 2692 240101',
      operatingHours: '08:00 AM - 08:00 PM',
      status: 'open',
      capacityPacksPerDay: 120,
      isDemo: true,
    },
    {
      code: 'GS-BHR-02',
      name: 'Boriavi Rural Care Hub',
      address: 'Station Road, Opp. Gram Panchayat',
      village: 'Boriavi',
      district: 'Anand',
      state: 'Gujarat',
      pincode: '387310',
      latitude: 22.6168,
      longitude: 72.9312,
      coverageRadiusKm: 10,
      phone: '+91 2692 271204',
      operatingHours: '08:30 AM - 07:30 PM',
      status: 'open',
      capacityPacksPerDay: 85,
      isDemo: true,
    },
    {
      code: 'GS-KRK-03',
      name: 'Karamsad Community Pharmacy',
      address: 'Main Bazaar Chowk, Karamsad',
      village: 'Karamsad',
      district: 'Anand',
      state: 'Gujarat',
      pincode: '388325',
      latitude: 22.5482,
      longitude: 72.8935,
      coverageRadiusKm: 10,
      phone: '+91 2692 232310',
      operatingHours: '08:00 AM - 08:00 PM',
      status: 'open',
      capacityPacksPerDay: 95,
      isDemo: true,
    },
    {
      code: 'GS-ODV-04',
      name: 'Ode Village Dispensing Point',
      address: 'Bus Stand Lane, Ode',
      village: 'Ode',
      district: 'Anand',
      state: 'Gujarat',
      pincode: '388210',
      latitude: 22.6204,
      longitude: 73.1121,
      coverageRadiusKm: 10,
      phone: '+91 2692 281412',
      operatingHours: '09:00 AM - 07:00 PM',
      status: 'busy',
      capacityPacksPerDay: 70,
      isDemo: true,
    },
    {
      code: 'GS-BRD-05',
      name: 'Borsad Seva Dispensing Station',
      address: 'Hospital Cross Road, Borsad',
      village: 'Borsad',
      district: 'Anand',
      state: 'Gujarat',
      pincode: '388540',
      latitude: 22.4109,
      longitude: 72.8987,
      coverageRadiusKm: 10,
      phone: '+91 2696 220515',
      operatingHours: '08:00 AM - 07:30 PM',
      status: 'open',
      capacityPacksPerDay: 100,
      isDemo: true,
    },
  ];

  const insertedStations = [];
  for (const s of stationSeed) {
    const [row] = await db
      .insert(dispensingStations)
      .values(s)
      .onConflictDoNothing({ target: dispensingStations.code })
      .returning();
    if (row) {
      insertedStations.push(row);
    } else {
      const [existing] = await db
        .select()
        .from(dispensingStations)
        .where(eq(dispensingStations.code, s.code))
        .limit(1);
      if (existing) insertedStations.push(existing);
    }
  }

  const st1 = insertedStations[0];
  const st2 = insertedStations[1];
  const st3 = insertedStations[2];

  // 2. Demo Users (all 5 roles + extra patients)
  const upsertUser = async (data: {
    email: string;
    role: string;
    fullName: string;
    phone: string;
    avatarUrl: string;
    preferredLanguage: string;
  }) => {
    const [row] = await db
      .insert(users)
      .values({
        email: data.email,
        passwordHash: demoPasswordHash,
        role: data.role,
        fullName: data.fullName,
        phone: data.phone,
        avatarUrl: data.avatarUrl,
        preferredLanguage: data.preferredLanguage,
        isDemo: true,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          fullName: data.fullName,
          role: data.role,
          avatarUrl: data.avatarUrl,
          passwordHash: demoPasswordHash,
        },
      })
      .returning();
    return row;
  };

  const patient1 = await upsertUser({
    email: 'meera.patel@demo.medibridge',
    role: 'patient',
    fullName: 'Meera Patel (Demo)',
    phone: '+91 98250 11201',
    avatarUrl: '/src/assets/images/avatar_patient_elder_1798049512250.jpg',
    preferredLanguage: 'gu',
  });

  const patient2 = await upsertUser({
    email: 'ramesh.solanki@demo.medibridge',
    role: 'patient',
    fullName: 'Ramesh Solanki (Demo)',
    phone: '+91 98250 11202',
    avatarUrl: '',
    preferredLanguage: 'hi',
  });

  const patient3 = await upsertUser({
    email: 'savita.desai@demo.medibridge',
    role: 'patient',
    fullName: 'Savita Desai (Demo)',
    phone: '+91 98250 11203',
    avatarUrl: '',
    preferredLanguage: 'en',
  });

  const pharmacist1 = await upsertUser({
    email: 'kiran.pharmacist@demo.medibridge',
    role: 'pharmacist',
    fullName: 'Kiran Mehta, B.Pharm (Demo)',
    phone: '+91 98250 22301',
    avatarUrl: '/src/assets/images/avatar_pharmacist_1798049511018.jpg',
    preferredLanguage: 'en',
  });

  const caregiver1 = await upsertUser({
    email: 'anita.family@demo.medibridge',
    role: 'caregiver',
    fullName: 'Anita Patel (Demo)',
    phone: '+91 98250 33401',
    avatarUrl: '',
    preferredLanguage: 'gu',
  });

  const doctor1 = await upsertUser({
    email: 'dr.priya@demo.medibridge',
    role: 'doctor',
    fullName: 'Dr. Priya Nair (Demo)',
    phone: '+91 98250 44501',
    avatarUrl: '/src/assets/images/avatar_doctor_1798049513091.jpg',
    preferredLanguage: 'en',
  });

  const admin1 = await upsertUser({
    email: 'admin@demo.medibridge',
    role: 'admin',
    fullName: 'Vikram Joshi (Demo Admin)',
    phone: '+91 98250 55601',
    avatarUrl: '',
    preferredLanguage: 'en',
  });

  // 3. Profiles
  await db
    .insert(patientProfiles)
    .values([
      {
        userId: patient1.id,
        age: 68,
        gender: 'Female',
        village: 'Lambhvel',
        address: '14 Patel Faliyu, Lambhvel, Anand',
        latitude: 22.5812,
        longitude: 72.9214,
        emergencyContactName: 'Anita Patel (Daughter)',
        emergencyContactPhone: '+91 98250 33401',
        preferredLanguage: 'gu',
        assignedStationId: st1?.id ?? null,
        assignedDoctorId: doctor1.id,
        allergies: 'Sulfa drugs (mild rash)',
        conditions: 'Type 2 Diabetes, Hypertension',
        largeTextEnabled: false,
        highContrastEnabled: false,
        voiceRemindersEnabled: true,
        browserNotificationsEnabled: false,
      },
      {
        userId: patient2.id,
        age: 59,
        gender: 'Male',
        village: 'Boriavi',
        address: '22 Station Road, Boriavi',
        latitude: 22.615,
        longitude: 72.94,
        emergencyContactName: 'Suresh Solanki (Son)',
        emergencyContactPhone: '+91 98250 33409',
        preferredLanguage: 'hi',
        assignedStationId: st2?.id ?? null,
        assignedDoctorId: doctor1.id,
        allergies: 'None reported',
        conditions: 'Hypertension, Mild Dyslipidemia',
      },
      {
        userId: patient3.id,
        age: 72,
        gender: 'Female',
        village: 'Karamsad',
        address: '8 Shantinagar Society, Karamsad',
        latitude: 22.549,
        longitude: 72.895,
        emergencyContactName: 'Nitin Desai (Nephew)',
        emergencyContactPhone: '+91 98250 33418',
        preferredLanguage: 'en',
        assignedStationId: st3?.id ?? null,
        assignedDoctorId: doctor1.id,
        allergies: 'Aspirin intolerance',
        conditions: 'Type 2 Diabetes, Osteoarthritis',
      },
    ])
    .onConflictDoNothing({ target: patientProfiles.userId });

  await db
    .insert(doctorProfiles)
    .values({
      userId: doctor1.id,
      licenseNumber: 'GMC-DEMO-44821',
      specialty: 'Community & Family Medicine',
      clinicName: 'Arogya Rural Care Clinic (Demo)',
      clinicPhone: '+91 2692 248001',
      availability: 'Mon-Sat · 09:00 AM - 05:00 PM',
    })
    .onConflictDoNothing({ target: doctorProfiles.userId });

  await db
    .insert(pharmacistProfiles)
    .values({
      userId: pharmacist1.id,
      licenseNumber: 'GSPC-DEMO-19044',
      stationId: st1?.id ?? null,
      shiftHours: '08:00 AM - 04:00 PM',
    })
    .onConflictDoNothing({ target: pharmacistProfiles.userId });

  // 4. Caregiver consent link
  const existingLinks = await db
    .select()
    .from(caregiverLinks)
    .where(eq(caregiverLinks.patientId, patient1.id));
  if (existingLinks.length === 0) {
    await db.insert(caregiverLinks).values([
      {
        patientId: patient1.id,
        caregiverId: caregiver1.id,
        relationship: 'Daughter',
        consentStatus: 'approved',
        canViewSchedule: true,
        canViewAdherence: true,
        canReceiveMissedDoseAlerts: true,
        canViewRefills: true,
      },
      {
        patientId: patient2.id,
        caregiverId: caregiver1.id,
        relationship: 'Neighbor Support',
        consentStatus: 'approved',
        canViewSchedule: true,
        canViewAdherence: true,
        canReceiveMissedDoseAlerts: true,
        canViewRefills: false,
      },
    ]);
  }

  // 5. Inventory for Station 1..3
  const existingInv = await db.select({ count: sql<number>`count(*)::int` }).from(stationInventory);
  if ((existingInv[0]?.count ?? 0) === 0 && st1 && st2 && st3) {
    await db.insert(stationInventory).values([
      { stationId: st1.id, medicineName: 'Metformin', strength: '500 mg', form: 'Tablet', stockUnits: 640, reorderLevel: 150, expiryDate: '2027-09-30', status: 'in_stock' },
      { stationId: st1.id, medicineName: 'Amlodipine', strength: '5 mg', form: 'Tablet', stockUnits: 390, reorderLevel: 120, expiryDate: '2027-11-15', status: 'in_stock' },
      { stationId: st1.id, medicineName: 'Atorvastatin', strength: '10 mg', form: 'Tablet', stockUnits: 95, reorderLevel: 120, expiryDate: '2027-06-30', status: 'low_stock' },
      { stationId: st1.id, medicineName: 'Pantoprazole', strength: '40 mg', form: 'Tablet', stockUnits: 280, reorderLevel: 100, expiryDate: '2028-01-20', status: 'in_stock' },
      { stationId: st1.id, medicineName: 'Vitamin D3', strength: '60000 IU', form: 'Sachet', stockUnits: 24, reorderLevel: 40, expiryDate: '2027-05-10', status: 'low_stock' },
      { stationId: st2.id, medicineName: 'Metformin', strength: '500 mg', form: 'Tablet', stockUnits: 410, reorderLevel: 120, expiryDate: '2027-10-31', status: 'in_stock' },
      { stationId: st2.id, medicineName: 'Losartan', strength: '50 mg', form: 'Tablet', stockUnits: 220, reorderLevel: 80, expiryDate: '2027-08-31', status: 'in_stock' },
      { stationId: st3.id, medicineName: 'Glimepiride', strength: '1 mg', form: 'Tablet', stockUnits: 185, reorderLevel: 80, expiryDate: '2027-12-01', status: 'in_stock' },
    ]);
  }

  // 6. Prescriptions (1 approved for Meera, 1 pending verification for Ramesh, 1 approved for Savita)
  const existingRx = await db.select({ count: sql<number>`count(*)::int` }).from(prescriptions);
  if ((existingRx[0]?.count ?? 0) === 0) {
    const [rx1] = await db
      .insert(prescriptions)
      .values({
        patientId: patient1.id,
        stationId: st1?.id ?? null,
        doctorName: 'Dr. Priya Nair (Demo)',
        prescriptionDate: dateOffset(-10),
        fileUrl: '/src/assets/images/sample_prescription_doc_1798049510272.jpg',
        fileMimeType: 'image/jpeg',
        fileOriginalName: 'meera_patel_demo_rx.jpg',
        status: 'approved',
        aiUnclearNotes: 'All entries double-checked and approved by pharmacist.',
        pharmacistNotes: 'Verified with Dr. Priya Nair. Pack organized as Morning / Afternoon / Night.',
        verifiedById: pharmacist1.id,
        verifiedAt: new Date(Date.now() - 9 * 86400000),
        isDemo: true,
      })
      .returning();

    const rx1Meds = await db
      .insert(prescriptionMedications)
      .values([
        {
          prescriptionId: rx1.id,
          medicineName: 'Metformin',
          genericName: 'Metformin Hydrochloride',
          strength: '500 mg',
          form: 'Tablet',
          dosage: '1 tablet',
          frequencyCode: 'BD',
          morningQty: 1,
          afternoonQty: 0,
          nightQty: 1,
          durationDays: 30,
          totalQuantity: 60,
          foodTiming: 'after_food',
          purposeSimple: 'Helps keep blood sugar levels steady.',
          instructionsVerified: 'Take 1 tablet after breakfast and 1 tablet after dinner with water.',
          unclearFlag: false,
          isVerified: true,
          verifiedById: pharmacist1.id,
        },
        {
          prescriptionId: rx1.id,
          medicineName: 'Amlodipine',
          genericName: 'Amlodipine Besylate',
          strength: '5 mg',
          form: 'Tablet',
          dosage: '1 tablet',
          frequencyCode: 'OD',
          morningQty: 1,
          afternoonQty: 0,
          nightQty: 0,
          durationDays: 30,
          totalQuantity: 30,
          foodTiming: 'after_food',
          purposeSimple: 'Supports healthy blood pressure.',
          instructionsVerified: 'Take 1 tablet every morning at the same time after breakfast.',
          unclearFlag: false,
          isVerified: true,
          verifiedById: pharmacist1.id,
        },
        {
          prescriptionId: rx1.id,
          medicineName: 'Atorvastatin',
          genericName: 'Atorvastatin Calcium',
          strength: '10 mg',
          form: 'Tablet',
          dosage: '1 tablet',
          frequencyCode: 'HS',
          morningQty: 0,
          afternoonQty: 0,
          nightQty: 1,
          durationDays: 30,
          totalQuantity: 30,
          foodTiming: 'bedtime',
          purposeSimple: 'Helps manage cholesterol levels.',
          instructionsVerified: 'Take 1 tablet at night after dinner or before bedtime.',
          unclearFlag: false,
          isVerified: true,
          verifiedById: pharmacist1.id,
        },
        {
          prescriptionId: rx1.id,
          medicineName: 'Calcium + Vit D3',
          genericName: 'Calcium Carbonate + Cholecalciferol',
          strength: '500 mg',
          form: 'Tablet',
          dosage: '1 tablet',
          frequencyCode: 'OD',
          morningQty: 0,
          afternoonQty: 1,
          nightQty: 0,
          durationDays: 30,
          totalQuantity: 30,
          foodTiming: 'after_food',
          purposeSimple: 'Supports bone strength.',
          instructionsVerified: 'Take 1 tablet after lunch with a glass of water.',
          unclearFlag: false,
          isVerified: true,
          verifiedById: pharmacist1.id,
        },
      ])
      .returning();

    await db.insert(pharmacistVerifications).values({
      prescriptionId: rx1.id,
      pharmacistId: pharmacist1.id,
      decision: 'approved',
      checklistReadability: true,
      checklistDosage: true,
      checklistInteractions: true,
      checklistDuration: true,
      notes: 'Clear clinic pad. Confirmed dosage and meal timings.',
    });

    // Pending prescription for Ramesh (shows Pharmacist review workflow live!)
    const [rx2] = await db
      .insert(prescriptions)
      .values({
        patientId: patient2.id,
        stationId: st1?.id ?? null,
        doctorName: 'Dr. Priya Nair (Demo)',
        prescriptionDate: dateOffset(-1),
        fileUrl: '/src/assets/images/sample_prescription_doc_1798049510272.jpg',
        fileMimeType: 'image/jpeg',
        fileOriginalName: 'ramesh_solanki_demo_rx.jpg',
        status: 'pending_verification',
        aiUnclearNotes: 'Handwritten frequency for line 2 looks slightly smudged; confirm OD vs BD before approving.',
        pharmacistNotes: '',
        isDemo: true,
      })
      .returning();

    await db.insert(prescriptionMedications).values([
      {
        prescriptionId: rx2.id,
        medicineName: 'Metformin',
        genericName: 'Metformin HCl',
        strength: '500 mg',
        form: 'Tablet',
        dosage: '1 tablet',
        frequencyCode: 'BD',
        morningQty: 1,
        afternoonQty: 0,
        nightQty: 1,
        durationDays: 30,
        totalQuantity: 60,
        foodTiming: 'after_food',
        purposeSimple: 'Blood sugar management.',
        unclearFlag: false,
        isVerified: false,
      },
      {
        prescriptionId: rx2.id,
        medicineName: 'Losartan',
        genericName: 'Losartan Potassium',
        strength: '50 mg',
        form: 'Tablet',
        dosage: '1 tablet',
        frequencyCode: 'OD',
        morningQty: 1,
        afternoonQty: 0,
        nightQty: 0,
        durationDays: 30,
        totalQuantity: 30,
        foodTiming: 'after_food',
        purposeSimple: 'Blood pressure support.',
        unclearFlag: true,
        isVerified: false,
      },
    ]);

    // Schedules for Patient 1 (Meera)
    const scheduleRows = [];
    for (const m of rx1Meds) {
      if (m.morningQty > 0) {
        scheduleRows.push({
          patientId: patient1.id,
          prescriptionId: rx1.id,
          prescriptionMedicationId: m.id,
          medicineName: m.medicineName,
          strength: m.strength,
          dosage: `${m.morningQty} tablet`,
          timeSlot: 'morning',
          scheduledTime: '08:00',
          foodTiming: m.foodTiming,
          instructions: m.instructionsVerified || m.purposeSimple || '',
          startDate: dateOffset(-10),
          endDate: dateOffset(20),
          active: true,
        });
      }
      if (m.afternoonQty > 0) {
        scheduleRows.push({
          patientId: patient1.id,
          prescriptionId: rx1.id,
          prescriptionMedicationId: m.id,
          medicineName: m.medicineName,
          strength: m.strength,
          dosage: `${m.afternoonQty} tablet`,
          timeSlot: 'afternoon',
          scheduledTime: '13:30',
          foodTiming: m.foodTiming,
          instructions: m.instructionsVerified || m.purposeSimple || '',
          startDate: dateOffset(-10),
          endDate: dateOffset(20),
          active: true,
        });
      }
      if (m.nightQty > 0) {
        scheduleRows.push({
          patientId: patient1.id,
          prescriptionId: rx1.id,
          prescriptionMedicationId: m.id,
          medicineName: m.medicineName,
          strength: m.strength,
          dosage: `${m.nightQty} tablet`,
          timeSlot: 'night',
          scheduledTime: '20:30',
          foodTiming: m.foodTiming,
          instructions: m.instructionsVerified || m.purposeSimple || '',
          startDate: dateOffset(-10),
          endDate: dateOffset(20),
          active: true,
        });
      }
    }

    const insertedSchedules = await db
      .insert(medicationSchedules)
      .values(scheduleRows)
      .returning();

    // Reminders
    await db.insert(doseReminders).values(
      insertedSchedules.map((sc) => ({
        scheduleId: sc.id,
        patientId: patient1.id,
        reminderTime: sc.scheduledTime,
        language: 'gu',
        voiceEnabled: true,
        channel: 'voice',
        enabled: true,
      })),
    );

    // 7-day adherence logs for realistic charts & doctor summaries
    const adherenceBatch = [];
    for (let d = -6; d <= 0; d++) {
      const logDate = dateOffset(d);
      for (const sc of insertedSchedules) {
        if (d === 0 && sc.timeSlot === 'night') continue; // Upcoming tonight
        if (d === 0 && sc.timeSlot === 'afternoon') continue; // Upcoming afternoon
        const isMissed =
          (d === -4 && sc.timeSlot === 'afternoon') ||
          (d === -2 && sc.timeSlot === 'night' && sc.medicineName === 'Atorvastatin');
        const isDelayed = d === -1 && sc.timeSlot === 'morning' && sc.medicineName === 'Amlodipine';
        adherenceBatch.push({
          scheduleId: sc.id,
          patientId: patient1.id,
          logDate,
          timeSlot: sc.timeSlot,
          medicineName: `${sc.medicineName} ${sc.strength}`.trim(),
          dosage: sc.dosage,
          status: isMissed ? 'missed' : isDelayed ? 'delayed' : 'taken',
          delayMinutes: isDelayed ? 35 : 0,
          notes: isMissed ? 'Forgot while visiting relatives' : '',
          loggedById: patient1.id,
          caregiverNotified: isMissed,
        });
      }
    }
    // Add sample adherence for patient 2
    for (let d = -6; d <= -1; d++) {
      adherenceBatch.push({
        patientId: patient2.id,
        logDate: dateOffset(d),
        timeSlot: 'morning',
        medicineName: 'Metformin 500 mg',
        dosage: '1 tablet',
        status: d === -3 ? 'missed' : 'taken',
        delayMinutes: 0,
        notes: d === -3 ? 'Out of stock reminder' : '',
        loggedById: patient2.id,
        caregiverNotified: d === -3,
      });
    }
    await db.insert(doseAdherenceLogs).values(adherenceBatch);

    // Pre-sorted medication pack (verified & ready for Meera!)
    const [pack1] = await db
      .insert(medicationPacks)
      .values({
        packCode: 'PK-AND-1042',
        prescriptionId: rx1.id,
        patientId: patient1.id,
        stationId: st1?.id ?? null,
        pharmacistId: pharmacist1.id,
        workflowStatus: 'ready_for_collection',
        daysSupply: 7,
        startDate: dateOffset(0),
        endDate: dateOffset(6),
        totalMorningTablets: 14,
        totalAfternoonTablets: 7,
        totalNightTablets: 14,
        checkIdentity: true,
        checkCount: true,
        checkLabels: true,
        checkExpiry: true,
        verifiedById: pharmacist1.id,
        verifiedAt: new Date(Date.now() - 86400000),
        notes: '7-day pre-sorted blister pouches sealed and labelled in Gujarati + English.',
      })
      .returning();

    const pItems = [];
    for (let day = 1; day <= 7; day++) {
      const pDate = dateOffset(day - 1);
      for (const m of rx1Meds) {
        if (m.morningQty > 0) {
          pItems.push({
            packId: pack1.id,
            dayNumber: day,
            packDate: pDate,
            timeSlot: 'morning',
            medicineName: m.medicineName,
            strength: m.strength,
            quantity: m.morningQty,
            instructions: m.instructionsVerified || '',
          });
        }
        if (m.afternoonQty > 0) {
          pItems.push({
            packId: pack1.id,
            dayNumber: day,
            packDate: pDate,
            timeSlot: 'afternoon',
            medicineName: m.medicineName,
            strength: m.strength,
            quantity: m.afternoonQty,
            instructions: m.instructionsVerified || '',
          });
        }
        if (m.nightQty > 0) {
          pItems.push({
            packId: pack1.id,
            dayNumber: day,
            packDate: pDate,
            timeSlot: 'night',
            medicineName: m.medicineName,
            strength: m.strength,
            quantity: m.nightQty,
            instructions: m.instructionsVerified || '',
          });
        }
      }
    }
    await db.insert(packItems).values(pItems);

    // Refill records
    await db.insert(refillRecords).values([
      {
        patientId: patient1.id,
        prescriptionId: rx1.id,
        stationId: st1?.id ?? null,
        medicineSummary: 'Metformin 500 mg + Amlodipine 5 mg + Atorvastatin 10 mg + Calcium D3',
        quantityDispensed: 150,
        dailyConsumption: 5,
        startDate: dateOffset(-24),
        estimatedRunOutDate: dateOffset(6),
        status: 'due_soon',
        notes: '7-day pack ready at Anand Central Gram Kendra.',
      },
      {
        patientId: patient2.id,
        stationId: st2?.id ?? null,
        medicineSummary: 'Metformin 500 mg (Monthly Pack)',
        quantityDispensed: 60,
        dailyConsumption: 2,
        startDate: dateOffset(-26),
        estimatedRunOutDate: dateOffset(4),
        status: 'requested',
        requestedAt: new Date(),
        notes: 'Patient requested refill ahead of travel.',
      },
    ]);

    // Side-effect reports + 1 red-flag escalation
    await db.insert(sideEffectReports).values({
      patientId: patient1.id,
      medicationName: 'Metformin 500 mg',
      symptomTitle: 'Mild stomach discomfort after morning dose',
      description: 'Felt mild nausea for about 30 minutes after taking the tablet with light tea.',
      severity: 'mild',
      onsetTime: '2 days ago',
      isRedFlag: false,
      aiTriageSummary: 'Non-urgent gastrointestinal note. Queued for routine physician review.',
      aiEmergencyGuidance: 'Always take with a full meal as directed on your pharmacist label. Seek medical advice if symptoms worsen or persist.',
      status: 'under_review',
      doctorId: doctor1.id,
    });

    const [urgentReport] = await db
      .insert(sideEffectReports)
      .values({
        patientId: patient3.id,
        medicationName: 'Glimepiride 1 mg',
        symptomTitle: 'Severe dizziness and sweating',
        description: 'Patient felt faint and experienced sudden severe dizziness with cold sweating this morning.',
        severity: 'severe',
        onsetTime: 'Today morning',
        isRedFlag: true,
        aiTriageSummary: 'Flagged for urgent doctor review due to possible low blood sugar or dizziness/fainting symptoms.',
        aiEmergencyGuidance: 'Seek immediate medical care or call 108 / 112 if fainting, confusion, or severe weakness persists. Do not drive.',
        status: 'escalated',
        doctorId: doctor1.id,
      })
      .returning();

    await db.insert(symptomEscalations).values({
      reportId: urgentReport.id,
      patientId: patient3.id,
      doctorId: doctor1.id,
      urgency: 'urgent',
      reason: 'Reported severe dizziness and near-fainting episode requiring immediate clinician assessment.',
      redFlagKeywords: 'faint, severe dizziness',
      status: 'open',
    });

    // Doctor notes (distinguishing verified clinical, patient reported, AI summary)
    await db.insert(doctorNotes).values([
      {
        patientId: patient1.id,
        doctorId: doctor1.id,
        noteType: 'clinical',
        sourceTag: 'verified_clinical',
        title: 'Quarterly Diabetes & BP Review',
        content: 'Blood pressure stable at 128/78 mmHg. Continue pharmacist-verified pre-sorted packs. Recheck HbA1c next month.',
        followUpDate: dateOffset(28),
      },
      {
        patientId: patient1.id,
        doctorId: doctor1.id,
        noteType: 'adherence_review',
        sourceTag: 'ai_summary',
        title: 'Automated 7-Day Adherence Snapshot',
        content: 'Patient completed 22 of 24 scheduled doses this week (91.7%). Two missed slots occurred in afternoon/night windows during travel.',
        followUpDate: dateOffset(7),
      },
    ]);

    // Notifications
    await db.insert(notifications).values([
      {
        userId: patient1.id,
        category: 'pack',
        title: 'Your 7-day medication pack is ready',
        message: 'Pack PK-AND-1042 has been verified by Pharmacist Kiran Mehta and is ready for pickup at Anand Central Gram Kendra.',
        language: 'en',
        linkTab: 'station',
      },
      {
        userId: caregiver1.id,
        category: 'missed_dose',
        title: 'Missed night dose alert (with consent)',
        message: 'Meera Patel (Demo) recorded a missed Atorvastatin 10 mg night dose 2 days ago.',
        language: 'en',
        linkTab: 'adherence',
      },
      {
        userId: doctor1.id,
        category: 'escalation',
        title: 'Urgent symptom escalation: Savita Desai (Demo)',
        message: 'Reported severe dizziness and sweating. Immediate clinician review requested.',
        language: 'en',
        linkTab: 'escalations',
      },
      {
        userId: pharmacist1.id,
        category: 'prescription',
        title: 'New prescription awaiting verification',
        message: 'Ramesh Solanki (Demo) uploaded a prescription with 1 flagged line for your review.',
        language: 'en',
        linkTab: 'verification',
      },
    ]);

    // Initial welcome AI message
    await db.insert(aiChatMessages).values({
      userId: patient1.id,
      role: 'assistant',
      language: 'en',
      content:
        'Namaste Meera ben! I am your MediBridge Care Copilot. I can explain your pharmacist-approved medicines in Gujarati, Hindi, or English, read your schedule aloud, or help you report any side effects to Dr. Priya Nair.',
      safetyWarning: '',
    });

    // Audit Logs
    await db.insert(auditLogs).values([
      {
        actorId: pharmacist1.id,
        actorRole: 'pharmacist',
        action: 'PACK_VERIFIED',
        entityType: 'medication_pack',
        entityId: pack1.id,
        summary: 'Verified pack PK-AND-1042 (all 4 safety checklist items confirmed).',
      },
      {
        actorId: admin1.id,
        actorRole: 'admin',
        action: 'NETWORK_INITIALIZED',
        entityType: 'dispensing_station',
        entityId: st1?.id ?? null,
        summary: 'Demo 10 km dispensing station network seeded with 5 fictional stations in Anand district.',
      },
    ]);
  }

  return { seeded: true, message: 'Demo healthcare ecosystem seeded successfully.' };
}
