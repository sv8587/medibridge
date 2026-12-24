import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from './src/db/index.ts';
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
} from './src/db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import {
  detectRedFlagKeywords,
  hashPassword,
  haversineKm,
  signSessionToken,
  verifyPassword,
} from './src/lib/security.ts';
import {
  explainMedicationSimple,
  extractPrescriptionWithGemini,
  runCareCopilotChat,
  triageSymptomReportWithGemini,
} from './src/lib/gemini.ts';
import { ensureDemoDataSeeded } from './src/server/seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Rate limiter for AI endpoints
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please wait a moment and try again.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  // Vercel Functions have a 4.5 MB request-body limit on Hobby. Keep
  // prescription files below that limit to leave room for multipart overhead.
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP images and PDF prescriptions are allowed.'));
    }
  },
});

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateIso: string, days: number): string {
  const d = new Date(dateIso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function logAudit(
  actorId: number | null,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: number | null,
  summary: string,
  metadata?: Record<string, unknown>,
) {
  try {
    await db.insert(auditLogs).values({
      actorId,
      actorRole,
      action,
      entityType,
      entityId,
      summary,
      metadata: metadata ?? null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

function handleServerError(res: express.Response, err: unknown, fallback: string) {
  console.error(fallback, err);
  const message = err instanceof Error && err.message.includes('GEMINI_API_KEY')
    ? 'AI service key is not configured in server secrets.'
    : fallback;
  res.status(500).json({ error: message });
}

// =========================================================
// HEALTH & DEMO SEED
// =========================================================
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'MediBridge API' });
});

app.post('/api/auth/demo-seed', async (_req, res) => {
  try {
    const result = await ensureDemoDataSeeded();
    res.json(result);
  } catch (err) {
    handleServerError(res, err, 'Failed to initialize demo dataset.');
  }
});

// =========================================================
// AUTH ROUTES
// =========================================================
const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().max(160),
  password: z.string().min(6).max(120),
  role: z.enum(['patient', 'pharmacist', 'caregiver', 'doctor']).default('patient'),
  phone: z.string().max(30).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'gu']).default('en'),
  age: z.number().int().min(1).max(120).optional(),
  village: z.string().max(100).optional(),
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration details.', issues: parsed.error.issues });
      return;
    }
    const data = parsed.data;
    const email = data.email.toLowerCase().trim();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = hashPassword(data.password);
    const [created] = await db
      .insert(users)
      .values({
        email,
        passwordHash,
        role: data.role,
        fullName: data.fullName.trim(),
        phone: data.phone || '',
        preferredLanguage: data.preferredLanguage,
        isDemo: false,
        isActive: true,
      })
      .returning();

    if (data.role === 'patient') {
      const stations = await db.select().from(dispensingStations).limit(1);
      await db.insert(patientProfiles).values({
        userId: created.id,
        age: data.age ?? 45,
        village: data.village ?? '',
        preferredLanguage: data.preferredLanguage,
        assignedStationId: stations[0]?.id ?? null,
      });
    } else if (data.role === 'doctor') {
      await db.insert(doctorProfiles).values({
        userId: created.id,
        licenseNumber: `PENDING-${created.id}`,
        specialty: 'General Medicine',
        clinicName: 'Community Health Clinic',
      });
    } else if (data.role === 'pharmacist') {
      const stations = await db.select().from(dispensingStations).limit(1);
      await db.insert(pharmacistProfiles).values({
        userId: created.id,
        licenseNumber: `PENDING-${created.id}`,
        stationId: stations[0]?.id ?? null,
      });
    }

    await logAudit(created.id, created.role, 'USER_REGISTERED', 'user', created.id, `Registered new ${created.role} account.`);
    const token = signSessionToken({ userId: created.id, email: created.email, role: created.role });
    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        role: created.role,
        fullName: created.fullName,
        phone: created.phone || '',
        avatarUrl: created.avatarUrl || '',
        preferredLanguage: created.preferredLanguage,
        isDemo: created.isDemo,
      },
    });
  } catch (err) {
    handleServerError(res, err, 'Registration failed.');
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase().trim();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated.' });
      return;
    }
    const token = signSessionToken({ userId: user.id, email: user.email, role: user.role });
    await logAudit(user.id, user.role, 'USER_LOGIN', 'user', user.id, `User signed in (${user.role}).`);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        phone: user.phone || '',
        avatarUrl: user.avatarUrl || '',
        preferredLanguage: user.preferredLanguage,
        isDemo: user.isDemo,
      },
    });
  } catch (err) {
    handleServerError(res, err, 'Sign in failed.');
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    let profile: Record<string, unknown> | null = null;
    if (u.role === 'patient') {
      const [p] = await db.select().from(patientProfiles).where(eq(patientProfiles.userId, u.id)).limit(1);
      profile = p ?? null;
    } else if (u.role === 'doctor') {
      const [p] = await db.select().from(doctorProfiles).where(eq(doctorProfiles.userId, u.id)).limit(1);
      profile = p ?? null;
    } else if (u.role === 'pharmacist') {
      const [p] = await db.select().from(pharmacistProfiles).where(eq(pharmacistProfiles.userId, u.id)).limit(1);
      profile = p ?? null;
    }
    const unreadRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, u.id), eq(notifications.isRead, false)));

    res.json({
      user: u,
      profile,
      unreadNotifications: unreadRows[0]?.count ?? 0,
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load profile.');
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    const schema = z.object({
      fullName: z.string().min(2).max(120).optional(),
      phone: z.string().max(30).optional(),
      preferredLanguage: z.enum(['en', 'hi', 'gu']).optional(),
      age: z.number().int().min(1).max(120).optional(),
      gender: z.string().max(30).optional(),
      village: z.string().max(120).optional(),
      address: z.string().max(240).optional(),
      emergencyContactName: z.string().max(120).optional(),
      emergencyContactPhone: z.string().max(40).optional(),
      assignedStationId: z.number().int().positive().nullable().optional(),
      allergies: z.string().max(240).optional(),
      conditions: z.string().max(240).optional(),
      largeTextEnabled: z.boolean().optional(),
      highContrastEnabled: z.boolean().optional(),
      voiceRemindersEnabled: z.boolean().optional(),
      browserNotificationsEnabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update payload.' });
      return;
    }
    const d = parsed.data;
    const userUpdates: Record<string, unknown> = { updatedAt: new Date() };
    if (d.fullName !== undefined) userUpdates['fullName'] = d.fullName;
    if (d.phone !== undefined) userUpdates['phone'] = d.phone;
    if (d.preferredLanguage !== undefined) userUpdates['preferredLanguage'] = d.preferredLanguage;

    const [updatedUser] = await db
      .update(users)
      .set(userUpdates)
      .where(eq(users.id, u.id))
      .returning();

    if (u.role === 'patient') {
      const existing = await db
        .select()
        .from(patientProfiles)
        .where(eq(patientProfiles.userId, u.id))
        .limit(1);
      const profilePatch: Record<string, unknown> = { updatedAt: new Date() };
      const fields = [
        'age',
        'gender',
        'village',
        'address',
        'emergencyContactName',
        'emergencyContactPhone',
        'preferredLanguage',
        'assignedStationId',
        'allergies',
        'conditions',
        'largeTextEnabled',
        'highContrastEnabled',
        'voiceRemindersEnabled',
        'browserNotificationsEnabled',
      ] as const;
      for (const f of fields) {
        if (d[f] !== undefined) profilePatch[f] = d[f];
      }
      if (existing.length > 0) {
        await db.update(patientProfiles).set(profilePatch).where(eq(patientProfiles.userId, u.id));
      } else {
        await db.insert(patientProfiles).values({ userId: u.id, ...profilePatch });
      }
    }

    res.json({
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
        fullName: updatedUser.fullName,
        phone: updatedUser.phone || '',
        avatarUrl: updatedUser.avatarUrl || '',
        preferredLanguage: updatedUser.preferredLanguage,
        isDemo: updatedUser.isDemo,
      },
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to update profile.');
  }
});

// =========================================================
// DISPENSING STATIONS
// =========================================================
app.get('/api/stations', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const stations = await db.select().from(dispensingStations).orderBy(dispensingStations.id);
    const lat = typeof req.query['lat'] === 'string' ? parseFloat(req.query['lat']) : NaN;
    const lng = typeof req.query['lng'] === 'string' ? parseFloat(req.query['lng']) : NaN;
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

    const enriched = stations
      .map((s) => ({
        ...s,
        distanceKm: hasCoords ? haversineKm(lat, lng, s.latitude, s.longitude) : undefined,
      }))
      .sort((a, b) => (hasCoords ? (a.distanceKm ?? 999) - (b.distanceKm ?? 999) : a.id - b.id));

    res.json({ stations: enriched });
  } catch (err) {
    handleServerError(res, err, 'Failed to load dispensing stations.');
  }
});

app.post('/api/stations', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      code: z.string().min(3).max(24),
      name: z.string().min(3).max(120),
      address: z.string().min(3).max(240),
      village: z.string().min(2).max(100),
      district: z.string().min(2).max(100).default('Anand'),
      state: z.string().max(60).default('Gujarat'),
      pincode: z.string().max(12).default(''),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      coverageRadiusKm: z.number().min(1).max(50).default(10),
      phone: z.string().min(5).max(30),
      operatingHours: z.string().max(80).default('08:00 AM - 08:00 PM'),
      capacityPacksPerDay: z.number().int().min(10).max(1000).default(80),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid station details.' });
      return;
    }
    const [created] = await db
      .insert(dispensingStations)
      .values({ ...parsed.data, status: 'open', isDemo: true })
      .returning();
    await logAudit(
      req.authUser!.id,
      req.authUser!.role,
      'STATION_CREATED',
      'dispensing_station',
      created.id,
      `Added dispensing station ${created.name} (${created.code}).`,
    );
    res.status(201).json({ station: created });
  } catch (err) {
    handleServerError(res, err, 'Failed to create station.');
  }
});

app.patch('/api/stations/:id', requireAuth, requireRole('pharmacist', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid station ID.' });
      return;
    }
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      address: z.string().max(240).optional(),
      phone: z.string().max(30).optional(),
      operatingHours: z.string().max(80).optional(),
      status: z.enum(['open', 'busy', 'closed']).optional(),
      capacityPacksPerDay: z.number().int().min(10).max(1000).optional(),
      coverageRadiusKm: z.number().min(1).max(50).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid station update.' });
      return;
    }
    const [updated] = await db
      .update(dispensingStations)
      .set(parsed.data)
      .where(eq(dispensingStations.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Station not found.' });
      return;
    }
    res.json({ station: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update station.');
  }
});

// =========================================================
// PATIENT DASHBOARD & SCHEDULES / DOSES / REMINDERS
// =========================================================
app.get('/api/patient/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const today = todayStr();
    const sevenDaysAgo = addDays(today, -6);

    const [profile] = await db
      .select()
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, userId))
      .limit(1);

    const station = profile?.assignedStationId
      ? (
          await db
            .select()
            .from(dispensingStations)
            .where(eq(dispensingStations.id, profile.assignedStationId))
            .limit(1)
        )[0] ?? null
      : null;

    const schedules = await db
      .select()
      .from(medicationSchedules)
      .where(and(eq(medicationSchedules.patientId, userId), eq(medicationSchedules.active, true)))
      .orderBy(medicationSchedules.scheduledTime);

    const recentLogs = await db
      .select()
      .from(doseAdherenceLogs)
      .where(eq(doseAdherenceLogs.patientId, userId))
      .orderBy(desc(doseAdherenceLogs.logDate), desc(doseAdherenceLogs.recordedAt))
      .limit(120);

    const todayLogs = recentLogs.filter((l) => l.logDate === today);
    const enrichedSchedules = schedules.map((sc) => {
      const match = todayLogs.find((l) => l.scheduleId === sc.id);
      return {
        ...sc,
        todayStatus: match ? match.status : 'upcoming',
      };
    });

    // Build 7-day trend
    const trend: Array<{ date: string; label: string; taken: number; missed: number; delayed: number }> = [];
    for (let i = -6; i <= 0; i++) {
      const dStr = addDays(today, i);
      const dayRows = recentLogs.filter((l) => l.logDate === dStr);
      const dt = new Date(dStr + 'T00:00:00Z');
      trend.push({
        date: dStr,
        label: dt.toLocaleDateString('en-US', { weekday: 'short' }),
        taken: dayRows.filter((r) => r.status === 'taken').length,
        missed: dayRows.filter((r) => r.status === 'missed').length,
        delayed: dayRows.filter((r) => r.status === 'delayed').length,
      });
    }

    const weekLogs = recentLogs.filter((l) => l.logDate >= sevenDaysAgo);
    const totalLogged = weekLogs.length;
    const takenCount = weekLogs.filter((l) => l.status === 'taken' || l.status === 'delayed').length;
    const missedCount = weekLogs.filter((l) => l.status === 'missed').length;
    const adherencePercent = totalLogged > 0 ? Math.round((takenCount / totalLogged) * 100) : 100;

    const refills = await db
      .select()
      .from(refillRecords)
      .where(eq(refillRecords.patientId, userId))
      .orderBy(desc(refillRecords.createdAt));

    const packs = await db
      .select()
      .from(medicationPacks)
      .where(eq(medicationPacks.patientId, userId))
      .orderBy(desc(medicationPacks.createdAt));

    const reminders = await db
      .select()
      .from(doseReminders)
      .where(eq(doseReminders.patientId, userId))
      .orderBy(doseReminders.reminderTime);

    const userNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(12);

    const rxList = await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.patientId, userId))
      .orderBy(desc(prescriptions.createdAt));

    const reports = await db
      .select()
      .from(sideEffectReports)
      .where(eq(sideEffectReports.patientId, userId))
      .orderBy(desc(sideEffectReports.createdAt));

    const links = await db
      .select({
        id: caregiverLinks.id,
        caregiverId: caregiverLinks.caregiverId,
        relationship: caregiverLinks.relationship,
        consentStatus: caregiverLinks.consentStatus,
        canViewSchedule: caregiverLinks.canViewSchedule,
        canViewAdherence: caregiverLinks.canViewAdherence,
        canReceiveMissedDoseAlerts: caregiverLinks.canReceiveMissedDoseAlerts,
        canViewRefills: caregiverLinks.canViewRefills,
        caregiverName: users.fullName,
        caregiverEmail: users.email,
        caregiverPhone: users.phone,
      })
      .from(caregiverLinks)
      .innerJoin(users, eq(caregiverLinks.caregiverId, users.id))
      .where(eq(caregiverLinks.patientId, userId));

    res.json({
      profile: profile ?? null,
      station,
      schedules: enrichedSchedules,
      adherence: {
        percent: adherencePercent,
        takenCount,
        missedCount,
        totalLogged,
        trend,
        recentLogs: recentLogs.slice(0, 20),
      },
      refills,
      packs,
      reminders,
      notifications: userNotifications,
      prescriptionsCount: rxList.length,
      openSideEffectsCount: reports.filter((r) => r.status !== 'resolved').length,
      caregiverLinks: links,
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load patient dashboard.');
  }
});

app.post('/api/doses/log', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      scheduleId: z.number().int().positive(),
      status: z.enum(['taken', 'missed', 'delayed']),
      delayMinutes: z.number().int().min(0).max(720).optional(),
      notes: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid dose log request.' });
      return;
    }
    const { scheduleId, status, delayMinutes, notes } = parsed.data;
    const [sc] = await db
      .select()
      .from(medicationSchedules)
      .where(and(eq(medicationSchedules.id, scheduleId), eq(medicationSchedules.patientId, req.authUser!.id)))
      .limit(1);
    if (!sc) {
      res.status(404).json({ error: 'Medication schedule entry not found.' });
      return;
    }

    const today = todayStr();
    const existing = await db
      .select()
      .from(doseAdherenceLogs)
      .where(
        and(
          eq(doseAdherenceLogs.scheduleId, sc.id),
          eq(doseAdherenceLogs.logDate, today),
          eq(doseAdherenceLogs.patientId, req.authUser!.id),
        ),
      )
      .limit(1);

    let caregiverNotified = false;
    if (status === 'missed') {
      const approvedLinks = await db
        .select()
        .from(caregiverLinks)
        .where(
          and(
            eq(caregiverLinks.patientId, req.authUser!.id),
            eq(caregiverLinks.consentStatus, 'approved'),
            eq(caregiverLinks.canReceiveMissedDoseAlerts, true),
          ),
        );
      for (const link of approvedLinks) {
        await db.insert(notifications).values({
          userId: link.caregiverId,
          category: 'missed_dose',
          title: `Missed dose alert: ${req.authUser!.fullName}`,
          message: `${sc.medicineName} ${sc.strength} (${sc.timeSlot}) was marked missed today${notes ? `: ${notes}` : '.'}`,
          language: req.authUser!.preferredLanguage || 'en',
          linkTab: 'alerts',
        });
        caregiverNotified = true;
      }
    }

    let saved;
    if (existing[0]) {
      const [upd] = await db
        .update(doseAdherenceLogs)
        .set({
          status,
          delayMinutes: delayMinutes ?? 0,
          notes: notes ?? '',
          recordedAt: new Date(),
          caregiverNotified: caregiverNotified || existing[0].caregiverNotified,
        })
        .where(eq(doseAdherenceLogs.id, existing[0].id))
        .returning();
      saved = upd;
    } else {
      const [ins] = await db
        .insert(doseAdherenceLogs)
        .values({
          scheduleId: sc.id,
          patientId: req.authUser!.id,
          logDate: today,
          timeSlot: sc.timeSlot,
          medicineName: `${sc.medicineName} ${sc.strength}`.trim(),
          dosage: sc.dosage,
          status,
          delayMinutes: delayMinutes ?? 0,
          notes: notes ?? '',
          loggedById: req.authUser!.id,
          caregiverNotified,
        })
        .returning();
      saved = ins;
    }

    await logAudit(
      req.authUser!.id,
      req.authUser!.role,
      'DOSE_LOGGED',
      'dose_adherence_log',
      saved.id,
      `Marked ${sc.medicineName} (${sc.timeSlot}) as ${status}.`,
    );

    res.json({ log: saved, caregiverNotified });
  } catch (err) {
    handleServerError(res, err, 'Failed to log dose.');
  }
});

app.patch('/api/reminders/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      reminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      language: z.enum(['en', 'hi', 'gu']).optional(),
      voiceEnabled: z.boolean().optional(),
      enabled: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid reminder settings.' });
      return;
    }
    const [updated] = await db
      .update(doseReminders)
      .set(parsed.data)
      .where(and(eq(doseReminders.id, id), eq(doseReminders.patientId, req.authUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    res.json({ reminder: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update reminder.');
  }
});

app.post('/api/reminders/:id/ack', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const [updated] = await db
      .update(doseReminders)
      .set({ lastAcknowledgedAt: new Date() })
      .where(and(eq(doseReminders.id, id), eq(doseReminders.patientId, req.authUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    res.json({ reminder: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to acknowledge reminder.');
  }
});

// =========================================================
// PRESCRIPTIONS & GEMINI OCR EXTRACTION
// =========================================================
async function loadPrescriptionsWithMeds(rows: (typeof prescriptions.$inferSelect)[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const meds = await db
    .select()
    .from(prescriptionMedications)
    .where(inArray(prescriptionMedications.prescriptionId, ids))
    .orderBy(prescriptionMedications.id);
  const allUsers = await db.select({ id: users.id, fullName: users.fullName }).from(users);
  const allStations = await db.select({ id: dispensingStations.id, name: dispensingStations.name }).from(dispensingStations);

  const userNameMap: Record<number, string> = {};
  for (const u of allUsers) userNameMap[u.id] = u.fullName;
  const stationMap: Record<number, string> = {};
  for (const s of allStations) stationMap[s.id] = s.name;

  return rows.map((r) => ({
    ...r,
    patientName: userNameMap[r.patientId] || 'Unknown patient',
    stationName: r.stationId ? stationMap[r.stationId] || '' : '',
    medications: meds.filter((m) => m.prescriptionId === r.id),
  }));
}

app.get('/api/prescriptions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    let rows;
    if (u.role === 'patient') {
      rows = await db
        .select()
        .from(prescriptions)
        .where(eq(prescriptions.patientId, u.id))
        .orderBy(desc(prescriptions.createdAt));
    } else if (u.role === 'pharmacist' || u.role === 'admin' || u.role === 'doctor') {
      rows = await db.select().from(prescriptions).orderBy(desc(prescriptions.createdAt));
    } else {
      res.status(403).json({ error: 'Not authorized to view prescriptions.' });
      return;
    }
    res.json({ prescriptions: await loadPrescriptionsWithMeds(rows) });
  } catch (err) {
    handleServerError(res, err, 'Failed to load prescriptions.');
  }
});

app.post('/api/prescriptions/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select a prescription image or PDF file.' });
      return;
    }
    const u = req.authUser!;
    const [profile] = await db
      .select()
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, u.id))
      .limit(1);
    const stationIdRaw = req.body?.stationId ? parseInt(String(req.body.stationId), 10) : profile?.assignedStationId ?? null;
    const doctorName = typeof req.body?.doctorName === 'string' ? req.body.doctorName.slice(0, 120) : '';
    const base64Data = file.buffer.toString('base64');

    const [created] = await db
      .insert(prescriptions)
      .values({
        patientId: u.id,
        stationId: Number.isFinite(stationIdRaw) ? stationIdRaw : null,
        doctorName,
        prescriptionDate: todayStr(),
        fileMimeType: file.mimetype,
        fileOriginalName: file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'),
        fileDataBase64: base64Data,
        status: 'uploaded',
        isDemo: u.isDemo,
      })
      .returning();

    await logAudit(
      u.id,
      u.role,
      'PRESCRIPTION_UPLOADED',
      'prescription',
      created.id,
      `Uploaded prescription file ${created.fileOriginalName}.`,
    );

    const [full] = await loadPrescriptionsWithMeds([created]);
    res.status(201).json({ prescription: full });
  } catch (err) {
    handleServerError(res, err, 'Failed to upload prescription.');
  }
});

app.post('/api/prescriptions/:id/extract', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid prescription ID.' });
      return;
    }
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.id, id)).limit(1);
    if (!rx) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }
    if (req.authUser!.role === 'patient' && rx.patientId !== req.authUser!.id) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!rx.fileDataBase64) {
      res.status(400).json({ error: 'This demo prescription does not have an inline uploaded binary. Upload a new prescription image or PDF to run live AI extraction.' });
      return;
    }

    const extracted = await extractPrescriptionWithGemini(rx.fileDataBase64, rx.fileMimeType || 'image/jpeg');

    await db.delete(prescriptionMedications).where(eq(prescriptionMedications.prescriptionId, rx.id));

    if (extracted.medications.length > 0) {
      await db.insert(prescriptionMedications).values(
        extracted.medications.map((m) => {
          const perDay = m.morningQty + m.afternoonQty + m.nightQty || 1;
          return {
            prescriptionId: rx.id,
            medicineName: m.medicineName,
            genericName: m.genericName,
            strength: m.strength,
            form: m.form,
            dosage: m.dosage,
            frequencyCode: m.frequencyCode,
            morningQty: m.morningQty,
            afternoonQty: m.afternoonQty,
            nightQty: m.nightQty,
            durationDays: m.durationDays || 0,
            totalQuantity: perDay * (m.durationDays || 0),
            foodTiming: m.foodTiming,
            purposeSimple: m.unclearReason ? `Review note: ${m.unclearReason}` : '',
            unclearFlag: m.unclearFlag,
            isVerified: false,
          };
        }),
      );
    }

    const [updated] = await db
      .update(prescriptions)
      .set({
        doctorName: extracted.doctorName || rx.doctorName,
        prescriptionDate: extracted.prescriptionDate || rx.prescriptionDate,
        aiExtractionRaw: extracted,
        aiUnclearNotes: extracted.unclearNotes,
        status: 'extracted',
        updatedAt: new Date(),
      })
      .where(eq(prescriptions.id, rx.id))
      .returning();

    const [full] = await loadPrescriptionsWithMeds([updated]);
    await logAudit(req.authUser!.id, req.authUser!.role, 'AI_OCR_EXTRACTED', 'prescription', rx.id, `Extracted ${extracted.medications.length} unverified medication line(s) via Gemini.`);
    res.json({ prescription: full });
  } catch (err) {
    handleServerError(res, err, 'Gemini prescription extraction failed.');
  }
});

app.patch('/api/prescriptions/:id/medications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.id, id)).limit(1);
    if (!rx) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }
    if (
      req.authUser!.role === 'patient' &&
      rx.patientId !== req.authUser!.id
    ) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const schema = z.object({
      doctorName: z.string().max(120).optional(),
      medications: z.array(
        z.object({
          medicineName: z.string().min(1).max(120),
          genericName: z.string().max(120).optional().default(''),
          strength: z.string().max(60).optional().default(''),
          form: z.string().max(40).optional().default('Tablet'),
          dosage: z.string().max(60).optional().default('1 tablet'),
          frequencyCode: z.enum(['OD', 'BD', 'TDS', 'HS', 'SOS']).default('OD'),
          morningQty: z.number().int().min(0).max(10).default(0),
          afternoonQty: z.number().int().min(0).max(10).default(0),
          nightQty: z.number().int().min(0).max(10).default(0),
          durationDays: z.number().int().min(0).max(365).default(30),
          foodTiming: z.enum(['before_food', 'after_food', 'with_food', 'bedtime', 'anytime']).default('after_food'),
          instructionsVerified: z.string().max(240).optional().default(''),
          unclearFlag: z.boolean().optional().default(false),
        }),
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid medication entries.' });
      return;
    }

    await db.delete(prescriptionMedications).where(eq(prescriptionMedications.prescriptionId, id));
    if (parsed.data.medications.length > 0) {
      await db.insert(prescriptionMedications).values(
        parsed.data.medications.map((m) => {
          const perDay = m.morningQty + m.afternoonQty + m.nightQty || 1;
          return {
            prescriptionId: id,
            medicineName: m.medicineName,
            genericName: m.genericName,
            strength: m.strength,
            form: m.form,
            dosage: m.dosage,
            frequencyCode: m.frequencyCode,
            morningQty: m.morningQty,
            afternoonQty: m.afternoonQty,
            nightQty: m.nightQty,
            durationDays: m.durationDays,
            totalQuantity: perDay * Math.max(m.durationDays, 1),
            foodTiming: m.foodTiming,
            instructionsVerified: m.instructionsVerified,
            unclearFlag: m.unclearFlag,
            isVerified: false,
          };
        }),
      );
    }

    if (parsed.data.doctorName !== undefined) {
      await db
        .update(prescriptions)
        .set({ doctorName: parsed.data.doctorName, updatedAt: new Date() })
        .where(eq(prescriptions.id, id));
    }

    const [updated] = await db.select().from(prescriptions).where(eq(prescriptions.id, id)).limit(1);
    const [full] = await loadPrescriptionsWithMeds([updated]);
    res.json({ prescription: full });
  } catch (err) {
    handleServerError(res, err, 'Failed to save medication corrections.');
  }
});

app.post('/api/prescriptions/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const [rx] = await db
      .select()
      .from(prescriptions)
      .where(and(eq(prescriptions.id, id), eq(prescriptions.patientId, req.authUser!.id)))
      .limit(1);
    if (!rx) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }
    const [updated] = await db
      .update(prescriptions)
      .set({ status: 'pending_verification', updatedAt: new Date() })
      .where(eq(prescriptions.id, id))
      .returning();

    const pharmacists = await db.select().from(users).where(eq(users.role, 'pharmacist'));
    for (const ph of pharmacists) {
      await db.insert(notifications).values({
        userId: ph.id,
        category: 'prescription',
        title: `New prescription awaiting verification (#${id})`,
        message: `${req.authUser!.fullName} submitted a prescription for pharmacist review.`,
        language: 'en',
        linkTab: 'verification',
        relatedId: id,
      });
    }

    await logAudit(req.authUser!.id, req.authUser!.role, 'PRESCRIPTION_SUBMITTED', 'prescription', id, 'Sent prescription to pharmacist verification queue.');
    const [full] = await loadPrescriptionsWithMeds([updated]);
    res.json({ prescription: full });
  } catch (err) {
    handleServerError(res, err, 'Failed to submit prescription.');
  }
});

// =========================================================
// PHARMACIST VERIFICATION & PRE-SORTED PACKS
// =========================================================
app.post('/api/pharmacist/prescriptions/:id/verify', requireAuth, requireRole('pharmacist'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      decision: z.enum(['approved', 'rejected']),
      checklistReadability: z.boolean(),
      checklistDosage: z.boolean(),
      checklistInteractions: z.boolean(),
      checklistDuration: z.boolean(),
      notes: z.string().max(400).default(''),
      packDays: z.number().int().min(1).max(30).default(7),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid verification data.' });
      return;
    }
    const d = parsed.data;
    if (
      d.decision === 'approved' &&
      !(d.checklistReadability && d.checklistDosage && d.checklistInteractions && d.checklistDuration)
    ) {
      res.status(400).json({ error: 'All four pharmacist safety checks must be confirmed before approval.' });
      return;
    }

    const [rx] = await db.select().from(prescriptions).where(eq(prescriptions.id, id)).limit(1);
    if (!rx) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }

    const meds = await db
      .select()
      .from(prescriptionMedications)
      .where(eq(prescriptionMedications.prescriptionId, id));

    await db.insert(pharmacistVerifications).values({
      prescriptionId: id,
      pharmacistId: req.authUser!.id,
      decision: d.decision,
      checklistReadability: d.checklistReadability,
      checklistDosage: d.checklistDosage,
      checklistInteractions: d.checklistInteractions,
      checklistDuration: d.checklistDuration,
      notes: d.notes,
    });

    const [updatedRx] = await db
      .update(prescriptions)
      .set({
        status: d.decision,
        pharmacistNotes: d.notes,
        verifiedById: req.authUser!.id,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(prescriptions.id, id))
      .returning();

    let createdPack = null;
    if (d.decision === 'approved') {
      await db
        .update(prescriptionMedications)
        .set({ isVerified: true, unclearFlag: false, verifiedById: req.authUser!.id })
        .where(eq(prescriptionMedications.prescriptionId, id));

      const start = todayStr();
      // Generate medication schedules from verified meds
      const newSchedules = [];
      for (const m of meds) {
        const end = addDays(start, Math.max(m.durationDays || 30, 1) - 1);
        const slotConfigs = [
          { slot: 'morning', qty: m.morningQty, time: '08:00' },
          { slot: 'afternoon', qty: m.afternoonQty, time: '13:30' },
          { slot: 'night', qty: m.nightQty, time: '20:30' },
        ];
        for (const sc of slotConfigs) {
          if (sc.qty > 0) {
            const [inserted] = await db
              .insert(medicationSchedules)
              .values({
                patientId: rx.patientId,
                prescriptionId: rx.id,
                prescriptionMedicationId: m.id,
                medicineName: m.medicineName,
                strength: m.strength || '',
                dosage: `${sc.qty} ${m.form?.toLowerCase() || 'tablet'}`,
                timeSlot: sc.slot,
                scheduledTime: sc.time,
                foodTiming: m.foodTiming || 'after_food',
                instructions: m.instructionsVerified || m.purposeSimple || `Approved by ${req.authUser!.fullName}`,
                startDate: start,
                endDate: end,
                active: true,
              })
              .returning();
            newSchedules.push(inserted);
            await db.insert(doseReminders).values({
              scheduleId: inserted.id,
              patientId: rx.patientId,
              reminderTime: sc.time,
              language: 'en',
              voiceEnabled: true,
              channel: 'voice',
              enabled: true,
            });
          }
        }
      }

      // Generate pre-sorted pack & items
      let morningTotal = 0;
      let afternoonTotal = 0;
      let nightTotal = 0;
      const packItemRows = [];
      for (let day = 1; day <= d.packDays; day++) {
        const packDate = addDays(start, day - 1);
        for (const m of meds) {
          if (m.morningQty > 0) {
            morningTotal += m.morningQty;
            packItemRows.push({
              dayNumber: day,
              packDate,
              timeSlot: 'morning',
              medicineName: m.medicineName,
              strength: m.strength || '',
              quantity: m.morningQty,
              instructions: m.instructionsVerified || `${m.foodTiming?.replace('_', ' ') || ''}`,
            });
          }
          if (m.afternoonQty > 0) {
            afternoonTotal += m.afternoonQty;
            packItemRows.push({
              dayNumber: day,
              packDate,
              timeSlot: 'afternoon',
              medicineName: m.medicineName,
              strength: m.strength || '',
              quantity: m.afternoonQty,
              instructions: m.instructionsVerified || `${m.foodTiming?.replace('_', ' ') || ''}`,
            });
          }
          if (m.nightQty > 0) {
            nightTotal += m.nightQty;
            packItemRows.push({
              dayNumber: day,
              packDate,
              timeSlot: 'night',
              medicineName: m.medicineName,
              strength: m.strength || '',
              quantity: m.nightQty,
              instructions: m.instructionsVerified || `${m.foodTiming?.replace('_', ' ') || ''}`,
            });
          }
        }
      }

      const packCode = `PK-${rx.id}-${Math.floor(1000 + Math.random() * 9000)}`;
      const [pack] = await db
        .insert(medicationPacks)
        .values({
          packCode,
          prescriptionId: rx.id,
          patientId: rx.patientId,
          stationId: rx.stationId,
          pharmacistId: req.authUser!.id,
          workflowStatus: 'packing_in_progress',
          daysSupply: d.packDays,
          startDate: start,
          endDate: addDays(start, d.packDays - 1),
          totalMorningTablets: morningTotal,
          totalAfternoonTablets: afternoonTotal,
          totalNightTablets: nightTotal,
          notes: d.notes || 'Generated automatically upon pharmacist prescription approval.',
        })
        .returning();
      if (packItemRows.length > 0) {
        await db.insert(packItems).values(packItemRows.map((it) => ({ ...it, packId: pack.id })));
      }
      createdPack = pack;

      // Create refill tracking record
      const totalQty = meds.reduce((sum, m) => sum + (m.totalQuantity || 0), 0);
      const dailyQty = meds.reduce((sum, m) => sum + m.morningQty + m.afternoonQty + m.nightQty, 0) || 1;
      const runOutDays = totalQty > 0 ? Math.max(Math.floor(totalQty / dailyQty), 1) : 30;
      await db.insert(refillRecords).values({
        patientId: rx.patientId,
        prescriptionId: rx.id,
        stationId: rx.stationId,
        medicineSummary: meds.map((m) => `${m.medicineName} ${m.strength}`.trim()).join(' + '),
        quantityDispensed: totalQty || dailyQty * runOutDays,
        dailyConsumption: dailyQty,
        startDate: start,
        estimatedRunOutDate: addDays(start, runOutDays),
        status: runOutDays <= 7 ? 'due_soon' : 'sufficient',
      });
    }

    await db.insert(notifications).values({
      userId: rx.patientId,
      category: 'prescription',
      title:
        d.decision === 'approved'
          ? 'Prescription verified and approved'
          : 'Prescription requires attention',
      message:
        d.decision === 'approved'
          ? `Your prescription (#${rx.id}) has been verified by ${req.authUser!.fullName}. Your daily medication schedule is now active and your pack is being prepared.`
          : `Pharmacist could not approve prescription (#${rx.id}). Reason: ${d.notes || 'Please upload a clearer copy or visit your station.'}`,
      language: 'en',
      linkTab: d.decision === 'approved' ? 'medicines' : 'prescriptions',
    });

    await logAudit(
      req.authUser!.id,
      req.authUser!.role,
      d.decision === 'approved' ? 'PRESCRIPTION_APPROVED' : 'PRESCRIPTION_REJECTED',
      'prescription',
      rx.id,
      `${d.decision === 'approved' ? 'Approved' : 'Rejected'} prescription #${rx.id}.`,
    );

    const [full] = await loadPrescriptionsWithMeds([updatedRx]);
    res.json({ prescription: full, pack: createdPack });
  } catch (err) {
    handleServerError(res, err, 'Failed to verify prescription.');
  }
});

app.get('/api/packs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    const rows =
      u.role === 'patient'
        ? await db.select().from(medicationPacks).where(eq(medicationPacks.patientId, u.id)).orderBy(desc(medicationPacks.createdAt))
        : await db.select().from(medicationPacks).orderBy(desc(medicationPacks.createdAt));

    const allUsers = await db.select({ id: users.id, fullName: users.fullName }).from(users);
    const allStations = await db.select({ id: dispensingStations.id, name: dispensingStations.name }).from(dispensingStations);
    const uMap: Record<number, string> = {};
    for (const x of allUsers) uMap[x.id] = x.fullName;
    const sMap: Record<number, string> = {};
    for (const s of allStations) sMap[s.id] = s.name;

    const ids = rows.map((r) => r.id);
    const items = ids.length > 0 ? await db.select().from(packItems).where(inArray(packItems.packId, ids)) : [];

    res.json({
      packs: rows.map((r) => ({
        ...r,
        patientName: uMap[r.patientId] || 'Patient',
        stationName: r.stationId ? sMap[r.stationId] || '' : '',
        items: items.filter((i) => i.packId === r.id),
      })),
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load medication packs.');
  }
});

app.patch('/api/packs/:id', requireAuth, requireRole('pharmacist'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      workflowStatus: z
        .enum([
          'received',
          'verification_pending',
          'approved',
          'packing_in_progress',
          'pack_verified',
          'ready_for_collection',
          'dispensed',
        ])
        .optional(),
      checkIdentity: z.boolean().optional(),
      checkCount: z.boolean().optional(),
      checkLabels: z.boolean().optional(),
      checkExpiry: z.boolean().optional(),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid pack update payload.' });
      return;
    }
    const [existing] = await db.select().from(medicationPacks).where(eq(medicationPacks.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Medication pack not found.' });
      return;
    }
    const d = parsed.data;
    const cId = d.checkIdentity ?? existing.checkIdentity;
    const cCount = d.checkCount ?? existing.checkCount;
    const cLabels = d.checkLabels ?? existing.checkLabels;
    const cExpiry = d.checkExpiry ?? existing.checkExpiry;
    const targetStatus = d.workflowStatus ?? existing.workflowStatus;

    if (
      ['pack_verified', 'ready_for_collection', 'dispensed'].includes(targetStatus) &&
      !(cId && cCount && cLabels && cExpiry)
    ) {
      res.status(400).json({
        error: 'All 4 pharmacist pack checklist verifications must be completed before marking the pack verified, ready, or dispensed.',
      });
      return;
    }

    const patch: Record<string, unknown> = {
      checkIdentity: cId,
      checkCount: cCount,
      checkLabels: cLabels,
      checkExpiry: cExpiry,
      workflowStatus: targetStatus,
      updatedAt: new Date(),
    };
    if (d.notes !== undefined) patch['notes'] = d.notes;
    if (targetStatus === 'pack_verified' && !existing.verifiedAt) {
      patch['verifiedById'] = req.authUser!.id;
      patch['verifiedAt'] = new Date();
    }
    if (targetStatus === 'ready_for_collection' && !existing.verifiedAt) {
      patch['verifiedById'] = req.authUser!.id;
      patch['verifiedAt'] = new Date();
    }
    if (targetStatus === 'dispensed') {
      patch['dispensedAt'] = new Date();
    }

    const [updated] = await db.update(medicationPacks).set(patch).where(eq(medicationPacks.id, id)).returning();

    if (targetStatus === 'ready_for_collection' || targetStatus === 'dispensed') {
      await db.insert(notifications).values({
        userId: existing.patientId,
        category: 'pack',
        title:
          targetStatus === 'ready_for_collection'
            ? `Medication pack ${existing.packCode} ready for collection`
            : `Medication pack ${existing.packCode} dispensed`,
        message:
          targetStatus === 'ready_for_collection'
            ? 'Your pharmacist-verified pre-sorted pack is ready at your dispensing station.'
            : 'Your pre-sorted pack has been collected from the dispensing station.',
        language: 'en',
        linkTab: 'station',
      });
    }

    await logAudit(
      req.authUser!.id,
      req.authUser!.role,
      'PACK_UPDATED',
      'medication_pack',
      id,
      `Pack ${existing.packCode} moved to ${targetStatus}.`,
    );

    res.json({ pack: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update medication pack.');
  }
});

// =========================================================
// REFILLS & INVENTORY
// =========================================================
app.get('/api/refills', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    const rows =
      u.role === 'patient'
        ? await db.select().from(refillRecords).where(eq(refillRecords.patientId, u.id)).orderBy(desc(refillRecords.createdAt))
        : await db.select().from(refillRecords).orderBy(desc(refillRecords.createdAt));

    const allUsers = await db.select({ id: users.id, fullName: users.fullName }).from(users);
    const allStations = await db.select({ id: dispensingStations.id, name: dispensingStations.name }).from(dispensingStations);
    const uMap: Record<number, string> = {};
    for (const x of allUsers) uMap[x.id] = x.fullName;
    const sMap: Record<number, string> = {};
    for (const s of allStations) sMap[s.id] = s.name;

    res.json({
      refills: rows.map((r) => ({
        ...r,
        patientName: uMap[r.patientId] || 'Patient',
        stationName: r.stationId ? sMap[r.stationId] || '' : '',
      })),
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load refills.');
  }
});

app.post('/api/refills/:id/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const [existing] = await db
      .select()
      .from(refillRecords)
      .where(and(eq(refillRecords.id, id), eq(refillRecords.patientId, req.authUser!.id)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Refill record not found.' });
      return;
    }
    const [updated] = await db
      .update(refillRecords)
      .set({ status: 'requested', requestedAt: new Date(), notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 240) : existing.notes })
      .where(eq(refillRecords.id, id))
      .returning();

    const pharmacists = await db.select().from(users).where(eq(users.role, 'pharmacist'));
    for (const ph of pharmacists) {
      await db.insert(notifications).values({
        userId: ph.id,
        category: 'refill',
        title: `Refill requested by ${req.authUser!.fullName}`,
        message: existing.medicineSummary,
        language: 'en',
        linkTab: 'requests',
      });
    }
    res.json({ refill: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to request refill.');
  }
});

app.patch('/api/refills/:id', requireAuth, requireRole('pharmacist'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      status: z.enum(['sufficient', 'due_soon', 'requested', 'preparing', 'ready', 'collected']),
      notes: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid refill status update.' });
      return;
    }
    const patch: Record<string, unknown> = { status: parsed.data.status };
    if (parsed.data.notes !== undefined) patch['notes'] = parsed.data.notes;
    if (parsed.data.status === 'collected') patch['fulfilledAt'] = new Date();
    const [updated] = await db.update(refillRecords).set(patch).where(eq(refillRecords.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Refill not found.' });
      return;
    }
    await db.insert(notifications).values({
      userId: updated.patientId,
      category: 'refill',
      title: `Refill status updated: ${parsed.data.status.replace('_', ' ')}`,
      message: updated.medicineSummary,
      language: 'en',
      linkTab: 'medicines',
    });
    res.json({ refill: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update refill status.');
  }
});

app.get('/api/inventory', requireAuth, requireRole('pharmacist', 'admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: stationInventory.id,
        stationId: stationInventory.stationId,
        stationName: dispensingStations.name,
        medicineName: stationInventory.medicineName,
        strength: stationInventory.strength,
        form: stationInventory.form,
        stockUnits: stationInventory.stockUnits,
        reorderLevel: stationInventory.reorderLevel,
        expiryDate: stationInventory.expiryDate,
        status: stationInventory.status,
      })
      .from(stationInventory)
      .innerJoin(dispensingStations, eq(stationInventory.stationId, dispensingStations.id))
      .orderBy(stationInventory.medicineName);
    res.json({ inventory: rows });
  } catch (err) {
    handleServerError(res, err, 'Failed to load station inventory.');
  }
});

app.post('/api/inventory', requireAuth, requireRole('pharmacist', 'admin'), async (req, res) => {
  try {
    const schema = z.object({
      stationId: z.number().int().positive(),
      medicineName: z.string().min(2).max(120),
      strength: z.string().max(60).default(''),
      form: z.string().max(40).default('Tablet'),
      stockUnits: z.number().int().min(0).max(100000),
      reorderLevel: z.number().int().min(0).max(10000).default(100),
      expiryDate: z.string().max(20).default('2027-12-31'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inventory entry.' });
      return;
    }
    const status =
      parsed.data.stockUnits === 0
        ? 'out_of_stock'
        : parsed.data.stockUnits <= parsed.data.reorderLevel
          ? 'low_stock'
          : 'in_stock';
    const [created] = await db.insert(stationInventory).values({ ...parsed.data, status }).returning();
    res.status(201).json({ item: created });
  } catch (err) {
    handleServerError(res, err, 'Failed to add inventory item.');
  }
});

app.patch('/api/inventory/:id', requireAuth, requireRole('pharmacist', 'admin'), async (req, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      stockUnits: z.number().int().min(0).max(100000),
      reorderLevel: z.number().int().min(0).max(10000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid stock update.' });
      return;
    }
    const [existing] = await db.select().from(stationInventory).where(eq(stationInventory.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    const reorder = parsed.data.reorderLevel ?? existing.reorderLevel;
    const status =
      parsed.data.stockUnits === 0
        ? 'out_of_stock'
        : parsed.data.stockUnits <= reorder
          ? 'low_stock'
          : 'in_stock';
    const [updated] = await db
      .update(stationInventory)
      .set({ stockUnits: parsed.data.stockUnits, reorderLevel: reorder, status, updatedAt: new Date() })
      .where(eq(stationInventory.id, id))
      .returning();
    res.json({ item: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update inventory.');
  }
});

// =========================================================
// CAREGIVER LINKS & CONSENT DASHBOARD
// =========================================================
app.post('/api/caregiver-links', requireAuth, requireRole('patient'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      caregiverEmail: z.string().email(),
      relationship: z.string().min(2).max(60).default('Family Member'),
      canViewSchedule: z.boolean().default(true),
      canViewAdherence: z.boolean().default(true),
      canReceiveMissedDoseAlerts: z.boolean().default(true),
      canViewRefills: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid caregiver email.' });
      return;
    }
    const [caregiver] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.caregiverEmail.toLowerCase().trim()))
      .limit(1);
    if (!caregiver) {
      res.status(404).json({ error: 'No registered caregiver found with that email. Try anita.family@demo.medibridge.' });
      return;
    }
    const [link] = await db
      .insert(caregiverLinks)
      .values({
        patientId: req.authUser!.id,
        caregiverId: caregiver.id,
        relationship: parsed.data.relationship,
        consentStatus: 'approved',
        canViewSchedule: parsed.data.canViewSchedule,
        canViewAdherence: parsed.data.canViewAdherence,
        canReceiveMissedDoseAlerts: parsed.data.canReceiveMissedDoseAlerts,
        canViewRefills: parsed.data.canViewRefills,
      })
      .returning();
    await logAudit(req.authUser!.id, 'patient', 'CAREGIVER_LINKED', 'caregiver_link', link.id, `Granted consent to caregiver ${caregiver.fullName}.`);
    res.status(201).json({ link });
  } catch (err) {
    handleServerError(res, err, 'Failed to link caregiver.');
  }
});

app.patch('/api/caregiver-links/:id', requireAuth, requireRole('patient'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      consentStatus: z.enum(['approved', 'revoked']).optional(),
      canViewSchedule: z.boolean().optional(),
      canViewAdherence: z.boolean().optional(),
      canReceiveMissedDoseAlerts: z.boolean().optional(),
      canViewRefills: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid consent update.' });
      return;
    }
    const [updated] = await db
      .update(caregiverLinks)
      .set(parsed.data)
      .where(and(eq(caregiverLinks.id, id), eq(caregiverLinks.patientId, req.authUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Caregiver link not found.' });
      return;
    }
    await logAudit(req.authUser!.id, 'patient', 'CONSENT_UPDATED', 'caregiver_link', id, `Updated caregiver consent (${updated.consentStatus}).`);
    res.json({ link: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update caregiver consent.');
  }
});

app.get('/api/caregiver/dashboard', requireAuth, requireRole('caregiver'), async (req: AuthRequest, res) => {
  try {
    const links = await db
      .select({
        id: caregiverLinks.id,
        patientId: caregiverLinks.patientId,
        relationship: caregiverLinks.relationship,
        consentStatus: caregiverLinks.consentStatus,
        canViewSchedule: caregiverLinks.canViewSchedule,
        canViewAdherence: caregiverLinks.canViewAdherence,
        canReceiveMissedDoseAlerts: caregiverLinks.canReceiveMissedDoseAlerts,
        canViewRefills: caregiverLinks.canViewRefills,
        patientName: users.fullName,
        patientPhone: users.phone,
        patientEmail: users.email,
      })
      .from(caregiverLinks)
      .innerJoin(users, eq(caregiverLinks.patientId, users.id))
      .where(and(eq(caregiverLinks.caregiverId, req.authUser!.id), eq(caregiverLinks.consentStatus, 'approved')));

    const patientsData = [];
    for (const link of links) {
      const schedules = link.canViewSchedule
        ? await db.select().from(medicationSchedules).where(and(eq(medicationSchedules.patientId, link.patientId), eq(medicationSchedules.active, true)))
        : [];
      const logs = link.canViewAdherence
        ? await db.select().from(doseAdherenceLogs).where(eq(doseAdherenceLogs.patientId, link.patientId)).orderBy(desc(doseAdherenceLogs.logDate)).limit(40)
        : [];
      const refills = link.canViewRefills
        ? await db.select().from(refillRecords).where(eq(refillRecords.patientId, link.patientId)).orderBy(desc(refillRecords.createdAt))
        : [];
      const [profile] = await db.select().from(patientProfiles).where(eq(patientProfiles.userId, link.patientId)).limit(1);
      const station = profile?.assignedStationId
        ? (await db.select().from(dispensingStations).where(eq(dispensingStations.id, profile.assignedStationId)).limit(1))[0] ?? null
        : null;
      const total = logs.length;
      const taken = logs.filter((l) => l.status === 'taken' || l.status === 'delayed').length;
      const missed = logs.filter((l) => l.status === 'missed').length;

      patientsData.push({
        link,
        patientName: link.patientName,
        patientPhone: link.patientPhone,
        village: profile?.village || '',
        station,
        schedules,
        adherence: link.canViewAdherence
          ? {
              percent: total > 0 ? Math.round((taken / total) * 100) : 100,
              takenCount: taken,
              missedCount: missed,
              recentLogs: logs.slice(0, 12),
            }
          : null,
        refills,
      });
    }

    const alerts = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    res.json({ patients: patientsData, alerts });
  } catch (err) {
    handleServerError(res, err, 'Failed to load caregiver dashboard.');
  }
});

// =========================================================
// AI CARE COPILOT (GEMINI)
// =========================================================
app.get('/api/ai/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const messages = await db
      .select()
      .from(aiChatMessages)
      .where(eq(aiChatMessages.userId, req.authUser!.id))
      .orderBy(aiChatMessages.createdAt)
      .limit(50);
    res.json({ messages });
  } catch (err) {
    handleServerError(res, err, 'Failed to load conversation history.');
  }
});

app.post('/api/ai/chat', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      message: z.string().min(1).max(800),
      language: z.enum(['en', 'hi', 'gu']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a short question.' });
      return;
    }

    const userId = req.authUser!.id;
    const schedules = await db
      .select()
      .from(medicationSchedules)
      .where(and(eq(medicationSchedules.patientId, userId), eq(medicationSchedules.active, true)));
    const refills = await db.select().from(refillRecords).where(eq(refillRecords.patientId, userId));
    const [profile] = await db.select().from(patientProfiles).where(eq(patientProfiles.userId, userId)).limit(1);

    const contextLines = [
      `Patient: ${req.authUser!.fullName}`,
      `Conditions (self/clinical record): ${profile?.conditions || 'Not listed'}`,
      `Known allergies: ${profile?.allergies || 'None reported'}`,
      `Pharmacist-approved active medicines:`,
      ...(schedules.length > 0
        ? schedules.map(
            (s) =>
              `- ${s.medicineName} ${s.strength}: ${s.dosage} in the ${s.timeSlot} (${s.scheduledTime}), ${s.foodTiming?.replace('_', ' ')}. Note: ${s.instructions}`,
          )
        : ['- No active pharmacist-approved medications yet.']),
      `Refill timelines:`,
      ...refills.map((r) => `- ${r.medicineSummary}: status ${r.status}, estimated run-out ${r.estimatedRunOutDate}`),
    ];

    const history = await db
      .select({ role: aiChatMessages.role, content: aiChatMessages.content })
      .from(aiChatMessages)
      .where(eq(aiChatMessages.userId, userId))
      .orderBy(desc(aiChatMessages.createdAt))
      .limit(6);

    const redFlags = detectRedFlagKeywords(parsed.data.message);

    await db.insert(aiChatMessages).values({
      userId,
      role: 'user',
      language: parsed.data.language,
      content: parsed.data.message,
      safetyWarning: '',
    });

    const aiRes = await runCareCopilotChat({
      question: parsed.data.message,
      language: parsed.data.language,
      patientContext: contextLines.join('\n'),
      history: history.reverse(),
    });

    const finalWarning =
      redFlags.length > 0
        ? `Urgent safety reminder: Mentioned concerning symptoms (${redFlags.join(', ')}). Please seek immediate medical attention or call 108 / 112, and submit a Side-Effect Report so your doctor is alerted.`
        : aiRes.safetyWarning;

    const [savedReply] = await db
      .insert(aiChatMessages)
      .values({
        userId,
        role: 'assistant',
        language: parsed.data.language,
        content: aiRes.reply,
        safetyWarning: finalWarning,
      })
      .returning();

    res.json({ message: savedReply, redFlagsDetected: redFlags.length > 0 });
  } catch (err) {
    handleServerError(res, err, 'Care Copilot could not respond right now.');
  }
});

app.post('/api/ai/explain-medication', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      medicineName: z.string().min(1).max(120),
      strength: z.string().max(60).default(''),
      dosage: z.string().max(60).default('1 tablet'),
      timeSlot: z.string().max(30).default('morning'),
      foodTiming: z.string().max(40).default('after_food'),
      instructions: z.string().max(240).default(''),
      language: z.enum(['en', 'hi', 'gu']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid medication details.' });
      return;
    }
    const explanation = await explainMedicationSimple(parsed.data);
    res.json({ explanation });
  } catch (err) {
    handleServerError(res, err, 'Could not generate medication explanation.');
  }
});

// =========================================================
// SIDE-EFFECT REPORTS & ESCALATIONS
// =========================================================
app.get('/api/side-effects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const u = req.authUser!;
    const rows =
      u.role === 'patient'
        ? await db.select().from(sideEffectReports).where(eq(sideEffectReports.patientId, u.id)).orderBy(desc(sideEffectReports.createdAt))
        : await db.select().from(sideEffectReports).orderBy(desc(sideEffectReports.createdAt));

    const allUsers = await db.select({ id: users.id, fullName: users.fullName }).from(users);
    const uMap: Record<number, string> = {};
    for (const x of allUsers) uMap[x.id] = x.fullName;

    res.json({
      reports: rows.map((r) => ({
        ...r,
        patientName: uMap[r.patientId] || 'Patient',
        doctorName: r.doctorId ? uMap[r.doctorId] || '' : '',
      })),
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load side-effect reports.');
  }
});

app.post('/api/side-effects', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      medicationName: z.string().max(120).default(''),
      symptomTitle: z.string().min(2).max(140),
      description: z.string().min(5).max(800),
      severity: z.enum(['mild', 'moderate', 'severe']).default('mild'),
      onsetTime: z.string().max(80).default('Today'),
      language: z.enum(['en', 'hi', 'gu']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete the symptom details.' });
      return;
    }
    const d = parsed.data;
    const kwHits = detectRedFlagKeywords(`${d.symptomTitle} ${d.description}`);

    let triage = {
      isRedFlag: kwHits.length > 0 || d.severity === 'severe',
      urgency: (kwHits.length > 0 || d.severity === 'severe' ? 'urgent' : 'routine') as 'urgent' | 'high' | 'routine',
      summary:
        kwHits.length > 0 || d.severity === 'severe'
          ? 'Flagged for urgent physician review based on reported symptoms.'
          : 'Queued for routine doctor review. Never assume a symptom is harmless without clinical advice.',
      emergencyGuidance:
        kwHits.length > 0 || d.severity === 'severe'
          ? 'Please seek immediate medical attention or call 108 / 112 right away.'
          : 'Contact your local dispensing station or doctor if symptoms worsen.',
      escalationReason: kwHits.length > 0 ? `Detected urgent phrases: ${kwHits.join(', ')}` : '',
    };

    // Enrich with Gemini clinical intake triage (never crashes report creation if API unavailable)
    try {
      const aiTriage = await triageSymptomReportWithGemini(d);
      triage = {
        isRedFlag: triage.isRedFlag || aiTriage.isRedFlag,
        urgency:
          triage.urgency === 'urgent' || aiTriage.urgency === 'urgent'
            ? 'urgent'
            : aiTriage.urgency === 'high'
              ? 'high'
              : 'routine',
        summary: aiTriage.summary || triage.summary,
        emergencyGuidance: aiTriage.emergencyGuidance || triage.emergencyGuidance,
        escalationReason: aiTriage.escalationReason || triage.escalationReason,
      };
    } catch (aiErr) {
      console.error('Gemini triage fallback used:', aiErr);
    }

    const [profile] = await db
      .select()
      .from(patientProfiles)
      .where(eq(patientProfiles.userId, req.authUser!.id))
      .limit(1);
    const doctors = await db.select().from(users).where(eq(users.role, 'doctor'));
    const assignedDoctorId = profile?.assignedDoctorId ?? doctors[0]?.id ?? null;

    const [created] = await db
      .insert(sideEffectReports)
      .values({
        patientId: req.authUser!.id,
        medicationName: d.medicationName,
        symptomTitle: d.symptomTitle,
        description: d.description,
        severity: d.severity,
        onsetTime: d.onsetTime,
        isRedFlag: triage.isRedFlag,
        aiTriageSummary: triage.summary,
        aiEmergencyGuidance: triage.emergencyGuidance,
        status: triage.isRedFlag ? 'escalated' : 'open',
        doctorId: assignedDoctorId,
      })
      .returning();

    if (triage.isRedFlag) {
      await db.insert(symptomEscalations).values({
        reportId: created.id,
        patientId: req.authUser!.id,
        doctorId: assignedDoctorId,
        urgency: triage.urgency,
        reason: triage.escalationReason || 'Severe or concerning symptom flagged for human clinical review.',
        redFlagKeywords: kwHits.join(', '),
        status: 'open',
      });
    }

    if (assignedDoctorId) {
      await db.insert(notifications).values({
        userId: assignedDoctorId,
        category: 'escalation',
        title: triage.isRedFlag
          ? `URGENT Escalation: ${req.authUser!.fullName}`
          : `New side-effect report: ${req.authUser!.fullName}`,
        message: `${d.symptomTitle} (${d.severity}). ${triage.summary}`,
        language: 'en',
        linkTab: 'escalations',
        relatedId: created.id,
      });
    }

    await logAudit(
      req.authUser!.id,
      req.authUser!.role,
      triage.isRedFlag ? 'SYMPTOM_ESCALATED' : 'SIDE_EFFECT_REPORTED',
      'side_effect_report',
      created.id,
      `Reported "${d.symptomTitle}" (${d.severity}). Red flag: ${triage.isRedFlag}.`,
    );

    res.status(201).json({ report: created, triage });
  } catch (err) {
    handleServerError(res, err, 'Failed to submit side-effect report.');
  }
});

// =========================================================
// DOCTOR DASHBOARD
// =========================================================
app.get('/api/doctor/dashboard', requireAuth, requireRole('doctor'), async (_req, res) => {
  try {
    const patients = await db.select().from(users).where(eq(users.role, 'patient')).orderBy(users.fullName);
    const profiles = await db.select().from(patientProfiles);
    const schedules = await db.select().from(medicationSchedules).where(eq(medicationSchedules.active, true));
    const logs = await db.select().from(doseAdherenceLogs).orderBy(desc(doseAdherenceLogs.logDate));
    const reports = await db.select().from(sideEffectReports).orderBy(desc(sideEffectReports.createdAt));
    const escalations = await db.select().from(symptomEscalations).orderBy(desc(symptomEscalations.createdAt));
    const notes = await db.select().from(doctorNotes).orderBy(desc(doctorNotes.createdAt));

    const uMap: Record<number, string> = {};
    for (const p of patients) uMap[p.id] = p.fullName;

    const patientSummaries = patients.map((p) => {
      const prof = profiles.find((x) => x.userId === p.id);
      const pSched = schedules.filter((s) => s.patientId === p.id);
      const pLogs = logs.filter((l) => l.patientId === p.id);
      const taken = pLogs.filter((l) => l.status === 'taken' || l.status === 'delayed').length;
      const missed = pLogs.filter((l) => l.status === 'missed').length;
      const missedSlots: Record<string, number> = { morning: 0, afternoon: 0, night: 0 };
      for (const ml of pLogs.filter((l) => l.status === 'missed')) {
        missedSlots[ml.timeSlot] = (missedSlots[ml.timeSlot] ?? 0) + 1;
      }
      return {
        id: p.id,
        fullName: p.fullName,
        email: p.email,
        phone: p.phone,
        preferredLanguage: p.preferredLanguage,
        age: prof?.age ?? null,
        village: prof?.village ?? '',
        conditions: prof?.conditions ?? '',
        allergies: prof?.allergies ?? '',
        activeMedsCount: pSched.length,
        schedules: pSched,
        adherencePercent: pLogs.length > 0 ? Math.round((taken / pLogs.length) * 100) : 100,
        takenCount: taken,
        missedCount: missed,
        missedSlots,
        openReportsCount: reports.filter((r) => r.patientId === p.id && r.status !== 'resolved').length,
      };
    });

    res.json({
      patients: patientSummaries,
      escalations: escalations.map((e) => ({
        ...e,
        patientName: uMap[e.patientId] || 'Patient',
        report: reports.find((r) => r.id === e.reportId) ?? null,
      })),
      reports: reports.map((r) => ({ ...r, patientName: uMap[r.patientId] || 'Patient' })),
      notes: notes.map((n) => ({ ...n, patientName: uMap[n.patientId] || 'Patient' })),
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load doctor dashboard.');
  }
});

app.post('/api/doctor/escalations/:id/respond', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      status: z.enum(['acknowledged', 'resolved']),
      response: z.string().min(3).max(800),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid response data.' });
      return;
    }

    const [esc] = await db.select().from(symptomEscalations).where(eq(symptomEscalations.id, id)).limit(1);
    if (!esc) {
      res.status(404).json({ error: 'Escalation record not found.' });
      return;
    }

    const now = new Date();
    const [updatedEsc] = await db
      .update(symptomEscalations)
      .set({
        status: parsed.data.status,
        resolutionNotes: parsed.data.response,
        doctorId: req.authUser!.id,
        acknowledgedAt: esc.acknowledgedAt ?? now,
        resolvedAt: parsed.data.status === 'resolved' ? now : null,
      })
      .where(eq(symptomEscalations.id, id))
      .returning();

    await db
      .update(sideEffectReports)
      .set({
        status: parsed.data.status === 'resolved' ? 'resolved' : 'under_review',
        doctorResponse: parsed.data.response,
        doctorId: req.authUser!.id,
        updatedAt: now,
      })
      .where(eq(sideEffectReports.id, esc.reportId));

    await db.insert(notifications).values({
      userId: esc.patientId,
      category: 'escalation',
      title: `Doctor response from ${req.authUser!.fullName}`,
      message: parsed.data.response,
      language: 'en',
      linkTab: 'side-effects',
    });

    await logAudit(req.authUser!.id, 'doctor', 'ESCALATION_RESPONDED', 'symptom_escalation', id, `Doctor marked escalation ${parsed.data.status}.`);
    res.json({ escalation: updatedEsc });
  } catch (err) {
    handleServerError(res, err, 'Failed to respond to escalation.');
  }
});

app.post('/api/doctor/reports/:id/respond', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      status: z.enum(['under_review', 'resolved']),
      doctorResponse: z.string().min(3).max(800),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid response.' });
      return;
    }
    const [updated] = await db
      .update(sideEffectReports)
      .set({
        status: parsed.data.status,
        doctorResponse: parsed.data.doctorResponse,
        doctorId: req.authUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(sideEffectReports.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    await db.insert(notifications).values({
      userId: updated.patientId,
      category: 'escalation',
      title: `Update from ${req.authUser!.fullName}`,
      message: parsed.data.doctorResponse,
      language: 'en',
      linkTab: 'side-effects',
    });
    res.json({ report: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to save doctor response.');
  }
});

app.post('/api/doctor/notes', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      patientId: z.number().int().positive(),
      noteType: z.enum(['clinical', 'follow_up', 'adherence_review']).default('clinical'),
      sourceTag: z.enum(['verified_clinical', 'patient_reported', 'ai_summary']).default('verified_clinical'),
      title: z.string().min(2).max(120),
      content: z.string().min(4).max(1200),
      followUpDate: z.string().max(20).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid note fields.' });
      return;
    }
    const [created] = await db
      .insert(doctorNotes)
      .values({ ...parsed.data, doctorId: req.authUser!.id })
      .returning();
    await logAudit(req.authUser!.id, 'doctor', 'DOCTOR_NOTE_CREATED', 'doctor_note', created.id, `Added ${created.noteType} note for patient #${created.patientId}.`);
    res.status(201).json({ note: created });
  } catch (err) {
    handleServerError(res, err, 'Failed to save clinical note.');
  }
});

// =========================================================
// NOTIFICATIONS
// =========================================================
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    handleServerError(res, err, 'Failed to load notifications.');
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to mark notification read.');
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Failed to clear notifications.');
  }
});

// =========================================================
// ADMIN OVERVIEW
// =========================================================
app.get('/api/admin/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const allUsers = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        preferredLanguage: users.preferredLanguage,
        isDemo: users.isDemo,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(users.role, users.fullName);

    const stations = await db.select().from(dispensingStations).orderBy(dispensingStations.id);
    const rxRows = await db.select().from(prescriptions).orderBy(desc(prescriptions.createdAt));
    const packs = await db.select().from(medicationPacks).orderBy(desc(medicationPacks.createdAt));
    const logs = await db.select().from(doseAdherenceLogs);
    const refills = await db.select().from(refillRecords);
    const escalations = await db.select().from(symptomEscalations);
    const audits = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40);

    const totalLogs = logs.length;
    const takenLogs = logs.filter((l) => l.status === 'taken' || l.status === 'delayed').length;
    const adherencePercent = totalLogs > 0 ? Math.round((takenLogs / totalLogs) * 100) : 0;

    res.json({
      stats: {
        totalUsers: allUsers.length,
        patientsCount: allUsers.filter((u) => u.role === 'patient').length,
        pharmacistsCount: allUsers.filter((u) => u.role === 'pharmacist').length,
        doctorsCount: allUsers.filter((u) => u.role === 'doctor').length,
        caregiversCount: allUsers.filter((u) => u.role === 'caregiver').length,
        stationsCount: stations.length,
        prescriptionsTotal: rxRows.length,
        prescriptionsPending: rxRows.filter((r) => r.status === 'pending_verification').length,
        packsTotal: packs.length,
        packsReady: packs.filter((p) => p.workflowStatus === 'ready_for_collection').length,
        adherencePercent,
        refillsRequested: refills.filter((r) => r.status === 'requested' || r.status === 'due_soon').length,
        openEscalations: escalations.filter((e) => e.status !== 'resolved').length,
      },
      users: allUsers,
      stations,
      prescriptions: rxRows.map((r) => ({
        id: r.id,
        patientId: r.patientId,
        doctorName: r.doctorName,
        status: r.status,
        prescriptionDate: r.prescriptionDate,
        createdAt: r.createdAt,
      })),
      auditLogs: audits,
      adherenceBySlot: ['morning', 'afternoon', 'night'].map((slot) => {
        const sLogs = logs.filter((l) => l.timeSlot === slot);
        const sTaken = sLogs.filter((l) => l.status === 'taken' || l.status === 'delayed').length;
        const sMissed = sLogs.filter((l) => l.status === 'missed').length;
        return { slot: slot[0].toUpperCase() + slot.slice(1), taken: sTaken, missed: sMissed };
      }),
    });
  } catch (err) {
    handleServerError(res, err, 'Failed to load admin overview.');
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parseInt(String(req.params['id']), 10);
    const schema = z.object({
      role: z.enum(['patient', 'pharmacist', 'caregiver', 'doctor', 'admin']).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid user update.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        isActive: users.isActive,
      });
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAudit(req.authUser!.id, 'admin', 'USER_UPDATED', 'user', id, `Updated ${updated.email} role/status.`);
    res.json({ user: updated });
  } catch (err) {
    handleServerError(res, err, 'Failed to update user.');
  }
});

// =========================================================
// STATIC / VITE FRONTEND MOUNT
// =========================================================
async function start() {
  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
  const { createServer: createViteServer } = await import('vite');

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);
} else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`MediBridge server listening on http://0.0.0.0:${port}`);
  });
}

// Vercel imports the Express app as a serverless function. Local development
// continues to start the persistent Express + Vite server as before.
export default app;

if (process.env['VERCEL'] !== '1') {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
