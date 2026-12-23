import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('patient'), // patient | pharmacist | caregiver | doctor | admin
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  avatarUrl: text('avatar_url').default(''),
  preferredLanguage: text('preferred_language').notNull().default('en'), // en | hi | gu
  isDemo: boolean('is_demo').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dispensingStations = pgTable('dispensing_stations', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  village: text('village').notNull(),
  district: text('district').notNull(),
  state: text('state').notNull().default('Gujarat'),
  pincode: text('pincode').notNull().default(''),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  coverageRadiusKm: doublePrecision('coverage_radius_km').notNull().default(10),
  phone: text('phone').notNull(),
  operatingHours: text('operating_hours').notNull().default('08:00 AM - 08:00 PM'),
  status: text('status').notNull().default('open'), // open | busy | closed
  capacityPacksPerDay: integer('capacity_packs_per_day').notNull().default(80),
  isDemo: boolean('is_demo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const patientProfiles = pgTable('patient_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  age: integer('age').default(60),
  gender: text('gender').default(''),
  village: text('village').default(''),
  address: text('address').default(''),
  latitude: doublePrecision('latitude').default(22.5645),
  longitude: doublePrecision('longitude').default(72.9289),
  emergencyContactName: text('emergency_contact_name').default(''),
  emergencyContactPhone: text('emergency_contact_phone').default(''),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  assignedStationId: integer('assigned_station_id').references(() => dispensingStations.id),
  assignedDoctorId: integer('assigned_doctor_id').references(() => users.id),
  allergies: text('allergies').default('None reported'),
  conditions: text('conditions').default(''),
  largeTextEnabled: boolean('large_text_enabled').notNull().default(false),
  highContrastEnabled: boolean('high_contrast_enabled').notNull().default(false),
  voiceRemindersEnabled: boolean('voice_reminders_enabled').notNull().default(true),
  browserNotificationsEnabled: boolean('browser_notifications_enabled').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const caregiverLinks = pgTable('caregiver_links', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  caregiverId: integer('caregiver_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  relationship: text('relationship').notNull().default('Family Member'),
  consentStatus: text('consent_status').notNull().default('approved'), // pending | approved | revoked
  canViewSchedule: boolean('can_view_schedule').notNull().default(true),
  canViewAdherence: boolean('can_view_adherence').notNull().default(true),
  canReceiveMissedDoseAlerts: boolean('can_receive_missed_dose_alerts').notNull().default(true),
  canViewRefills: boolean('can_view_refills').notNull().default(true),
  consentGrantedAt: timestamp('consent_granted_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctorProfiles = pgTable('doctor_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  licenseNumber: text('license_number').notNull(),
  specialty: text('specialty').notNull().default('Community & Family Medicine'),
  clinicName: text('clinic_name').notNull(),
  clinicPhone: text('clinic_phone').default(''),
  availability: text('availability').default('Mon-Sat · 09:00 AM - 05:00 PM'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacistProfiles = pgTable('pharmacist_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  licenseNumber: text('license_number').notNull(),
  stationId: integer('station_id').references(() => dispensingStations.id),
  shiftHours: text('shift_hours').default('08:00 AM - 04:00 PM'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  stationId: integer('station_id').references(() => dispensingStations.id),
  doctorName: text('doctor_name').default(''),
  prescriptionDate: text('prescription_date').default(''),
  fileUrl: text('file_url').default(''),
  fileMimeType: text('file_mime_type').default(''),
  fileOriginalName: text('file_original_name').default(''),
  fileDataBase64: text('file_data_base64'),
  status: text('status').notNull().default('uploaded'), // uploaded | extracted | pending_verification | approved | rejected
  aiExtractionRaw: jsonb('ai_extraction_raw'),
  aiUnclearNotes: text('ai_unclear_notes').default(''),
  pharmacistNotes: text('pharmacist_notes').default(''),
  verifiedById: integer('verified_by_id').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  isDemo: boolean('is_demo').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const prescriptionMedications = pgTable('prescription_medications', {
  id: serial('id').primaryKey(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  genericName: text('generic_name').default(''),
  strength: text('strength').default(''),
  form: text('form').default('Tablet'),
  dosage: text('dosage').default('1 tablet'),
  frequencyCode: text('frequency_code').default('OD'), // OD | BD | TDS | HS | SOS
  morningQty: integer('morning_qty').notNull().default(0),
  afternoonQty: integer('afternoon_qty').notNull().default(0),
  nightQty: integer('night_qty').notNull().default(0),
  durationDays: integer('duration_days').notNull().default(30),
  totalQuantity: integer('total_quantity').notNull().default(30),
  foodTiming: text('food_timing').default('after_food'), // before_food | after_food | with_food | bedtime | anytime
  purposeSimple: text('purpose_simple').default(''),
  instructionsVerified: text('instructions_verified').default(''),
  unclearFlag: boolean('unclear_flag').notNull().default(false),
  isVerified: boolean('is_verified').notNull().default(false),
  verifiedById: integer('verified_by_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pharmacistVerifications = pgTable('pharmacist_verifications', {
  id: serial('id').primaryKey(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  pharmacistId: integer('pharmacist_id')
    .references(() => users.id)
    .notNull(),
  decision: text('decision').notNull(), // approved | rejected | revision_requested
  checklistReadability: boolean('checklist_readability').notNull().default(false),
  checklistDosage: boolean('checklist_dosage').notNull().default(false),
  checklistInteractions: boolean('checklist_interactions').notNull().default(false),
  checklistDuration: boolean('checklist_duration').notNull().default(false),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicationSchedules = pgTable('medication_schedules', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  prescriptionId: integer('prescription_id').references(() => prescriptions.id, {
    onDelete: 'set null',
  }),
  prescriptionMedicationId: integer('prescription_medication_id').references(
    () => prescriptionMedications.id,
    { onDelete: 'set null' },
  ),
  medicineName: text('medicine_name').notNull(),
  strength: text('strength').default(''),
  dosage: text('dosage').notNull(),
  timeSlot: text('time_slot').notNull(), // morning | afternoon | night
  scheduledTime: text('scheduled_time').notNull().default('08:00'),
  foodTiming: text('food_timing').default('after_food'),
  instructions: text('instructions').default(''),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicationPacks = pgTable('medication_packs', {
  id: serial('id').primaryKey(),
  packCode: text('pack_code').notNull().unique(),
  prescriptionId: integer('prescription_id')
    .references(() => prescriptions.id, { onDelete: 'cascade' })
    .notNull(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  stationId: integer('station_id').references(() => dispensingStations.id),
  pharmacistId: integer('pharmacist_id').references(() => users.id),
  workflowStatus: text('workflow_status').notNull().default('approved'), // received | verification_pending | approved | packing_in_progress | pack_verified | ready_for_collection | dispensed
  daysSupply: integer('days_supply').notNull().default(7),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  totalMorningTablets: integer('total_morning_tablets').notNull().default(0),
  totalAfternoonTablets: integer('total_afternoon_tablets').notNull().default(0),
  totalNightTablets: integer('total_night_tablets').notNull().default(0),
  checkIdentity: boolean('check_identity').notNull().default(false),
  checkCount: boolean('check_count').notNull().default(false),
  checkLabels: boolean('check_labels').notNull().default(false),
  checkExpiry: boolean('check_expiry').notNull().default(false),
  verifiedById: integer('verified_by_id').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  dispensedAt: timestamp('dispensed_at'),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const packItems = pgTable('pack_items', {
  id: serial('id').primaryKey(),
  packId: integer('pack_id')
    .references(() => medicationPacks.id, { onDelete: 'cascade' })
    .notNull(),
  dayNumber: integer('day_number').notNull(),
  packDate: text('pack_date').notNull(),
  timeSlot: text('time_slot').notNull(), // morning | afternoon | night
  medicineName: text('medicine_name').notNull(),
  strength: text('strength').default(''),
  quantity: integer('quantity').notNull().default(1),
  instructions: text('instructions').default(''),
});

export const doseReminders = pgTable('dose_reminders', {
  id: serial('id').primaryKey(),
  scheduleId: integer('schedule_id').references(() => medicationSchedules.id, {
    onDelete: 'cascade',
  }),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reminderTime: text('reminder_time').notNull(),
  language: text('language').notNull().default('en'),
  voiceEnabled: boolean('voice_enabled').notNull().default(true),
  channel: text('channel').notNull().default('app'), // app | browser | voice
  enabled: boolean('enabled').notNull().default(true),
  lastAcknowledgedAt: timestamp('last_acknowledged_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doseAdherenceLogs = pgTable('dose_adherence_logs', {
  id: serial('id').primaryKey(),
  scheduleId: integer('schedule_id').references(() => medicationSchedules.id, {
    onDelete: 'set null',
  }),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  logDate: text('log_date').notNull(), // YYYY-MM-DD
  timeSlot: text('time_slot').notNull(), // morning | afternoon | night
  medicineName: text('medicine_name').notNull(),
  dosage: text('dosage').default('1 tablet'),
  status: text('status').notNull().default('taken'), // taken | missed | delayed
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  delayMinutes: integer('delay_minutes').default(0),
  notes: text('notes').default(''),
  loggedById: integer('logged_by_id').references(() => users.id),
  caregiverNotified: boolean('caregiver_notified').notNull().default(false),
});

export const refillRecords = pgTable('refill_records', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  prescriptionId: integer('prescription_id').references(() => prescriptions.id, {
    onDelete: 'set null',
  }),
  stationId: integer('station_id').references(() => dispensingStations.id),
  medicineSummary: text('medicine_summary').notNull(),
  quantityDispensed: integer('quantity_dispensed').notNull().default(30),
  dailyConsumption: integer('daily_consumption').notNull().default(2),
  startDate: text('start_date').notNull(),
  estimatedRunOutDate: text('estimated_run_out_date').notNull(),
  status: text('status').notNull().default('due_soon'), // sufficient | due_soon | requested | preparing | ready | collected
  requestedAt: timestamp('requested_at'),
  fulfilledAt: timestamp('fulfilled_at'),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sideEffectReports = pgTable('side_effect_reports', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  medicationName: text('medication_name').default(''),
  symptomTitle: text('symptom_title').notNull(),
  description: text('description').notNull(),
  severity: text('severity').notNull().default('mild'), // mild | moderate | severe
  onsetTime: text('onset_time').default(''),
  isRedFlag: boolean('is_red_flag').notNull().default(false),
  aiTriageSummary: text('ai_triage_summary').default(''),
  aiEmergencyGuidance: text('ai_emergency_guidance').default(''),
  status: text('status').notNull().default('open'), // open | under_review | escalated | resolved
  doctorResponse: text('doctor_response').default(''),
  doctorId: integer('doctor_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const symptomEscalations = pgTable('symptom_escalations', {
  id: serial('id').primaryKey(),
  reportId: integer('report_id')
    .references(() => sideEffectReports.id, { onDelete: 'cascade' })
    .notNull(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id').references(() => users.id),
  urgency: text('urgency').notNull().default('routine'), // urgent | high | routine
  reason: text('reason').notNull(),
  redFlagKeywords: text('red_flag_keywords').default(''),
  acknowledgedAt: timestamp('acknowledged_at'),
  resolvedAt: timestamp('resolved_at'),
  resolutionNotes: text('resolution_notes').default(''),
  status: text('status').notNull().default('open'), // open | acknowledged | resolved
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('system'), // reminder | missed_dose | refill | prescription | pack | escalation | system
  title: text('title').notNull(),
  message: text('message').notNull(),
  language: text('language').notNull().default('en'),
  isRead: boolean('is_read').notNull().default(false),
  linkTab: text('link_tab').default(''),
  relatedId: integer('related_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctorNotes = pgTable('doctor_notes', {
  id: serial('id').primaryKey(),
  patientId: integer('patient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  doctorId: integer('doctor_id')
    .references(() => users.id)
    .notNull(),
  noteType: text('note_type').notNull().default('clinical'), // clinical | follow_up | adherence_review
  sourceTag: text('source_tag').notNull().default('verified_clinical'), // verified_clinical | patient_reported | ai_summary
  title: text('title').notNull(),
  content: text('content').notNull(),
  followUpDate: text('follow_up_date').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stationInventory = pgTable('station_inventory', {
  id: serial('id').primaryKey(),
  stationId: integer('station_id')
    .references(() => dispensingStations.id, { onDelete: 'cascade' })
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  strength: text('strength').default(''),
  form: text('form').default('Tablet'),
  stockUnits: integer('stock_units').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(100),
  expiryDate: text('expiry_date').default('2027-12-31'),
  status: text('status').notNull().default('in_stock'), // in_stock | low_stock | out_of_stock
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id),
  actorRole: text('actor_role').default('system'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id'),
  summary: text('summary').notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiChatMessages = pgTable('ai_chat_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // user | assistant
  language: text('language').notNull().default('en'),
  content: text('content').notNull(),
  safetyWarning: text('safety_warning').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
