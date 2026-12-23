import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface ExtractedMedication {
  medicineName: string;
  genericName: string;
  strength: string;
  form: string;
  dosage: string;
  frequencyCode: 'OD' | 'BD' | 'TDS' | 'HS' | 'SOS';
  morningQty: number;
  afternoonQty: number;
  nightQty: number;
  durationDays: number;
  foodTiming: 'before_food' | 'after_food' | 'with_food' | 'bedtime' | 'anytime';
  unclearFlag: boolean;
  unclearReason: string;
}

export interface PrescriptionExtractionResult {
  doctorName: string;
  prescriptionDate: string;
  unclearNotes: string;
  medications: ExtractedMedication[];
}

export async function extractPrescriptionWithGemini(
  base64Data: string,
  mimeType: string,
): Promise<PrescriptionExtractionResult> {
  const ai = getClient();
  const isPdf = mimeType === 'application/pdf';
  const block = isPdf
    ? { type: 'document' as const, mime_type: 'application/pdf', data: base64Data }
    : { type: 'image' as const, mime_type: mimeType || 'image/jpeg', data: base64Data };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are a careful medical prescription OCR assistant for a pharmacist verification portal. ' +
      'Extract only what is visibly written on the prescription. NEVER guess, invent, or assume missing medicine names, strengths, dosages, or durations. ' +
      'If any field is unreadable, smudged, ambiguous, or missing, leave it blank (or 0 for quantities) and set unclearFlag to true with a short unclearReason. ' +
      'Map timing codes accurately when explicitly written: OD (1 morning or specified), BD (1 morning + 1 night), TDS (1 morning + 1 afternoon + 1 night), HS (1 night/bedtime), SOS (0 scheduled, note as needed). ' +
      'All output is strictly unverified until a licensed pharmacist approves it.',
    input: [
      block,
      {
        type: 'text',
        text: 'Read this prescription carefully and return structured JSON matching the schema. Flag any unclear or illegible items honestly.',
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          doctorName: { type: 'string' },
          prescriptionDate: { type: 'string' },
          unclearNotes: { type: 'string' },
          medications: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                medicineName: { type: 'string' },
                genericName: { type: 'string' },
                strength: { type: 'string' },
                form: { type: 'string' },
                dosage: { type: 'string' },
                frequencyCode: { type: 'string', enum: ['OD', 'BD', 'TDS', 'HS', 'SOS'] },
                morningQty: { type: 'integer' },
                afternoonQty: { type: 'integer' },
                nightQty: { type: 'integer' },
                durationDays: { type: 'integer' },
                foodTiming: {
                  type: 'string',
                  enum: ['before_food', 'after_food', 'with_food', 'bedtime', 'anytime'],
                },
                unclearFlag: { type: 'boolean' },
                unclearReason: { type: 'string' },
              },
              required: [
                'medicineName',
                'strength',
                'dosage',
                'frequencyCode',
                'morningQty',
                'afternoonQty',
                'nightQty',
                'durationDays',
                'foodTiming',
                'unclearFlag',
              ],
            },
          },
        },
        required: ['doctorName', 'prescriptionDate', 'unclearNotes', 'medications'],
      },
    },
  });

  const text = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(text) as Partial<PrescriptionExtractionResult>;
  return {
    doctorName: typeof parsed.doctorName === 'string' ? parsed.doctorName : '',
    prescriptionDate: typeof parsed.prescriptionDate === 'string' ? parsed.prescriptionDate : '',
    unclearNotes: typeof parsed.unclearNotes === 'string' ? parsed.unclearNotes : '',
    medications: Array.isArray(parsed.medications)
      ? parsed.medications.map((m) => ({
          medicineName: m.medicineName || 'Unreadable medicine',
          genericName: m.genericName || '',
          strength: m.strength || '',
          form: m.form || 'Tablet',
          dosage: m.dosage || '1 tablet',
          frequencyCode: ['OD', 'BD', 'TDS', 'HS', 'SOS'].includes(m.frequencyCode)
            ? m.frequencyCode
            : 'OD',
          morningQty: Number.isFinite(m.morningQty) ? Math.max(0, m.morningQty) : 0,
          afternoonQty: Number.isFinite(m.afternoonQty) ? Math.max(0, m.afternoonQty) : 0,
          nightQty: Number.isFinite(m.nightQty) ? Math.max(0, m.nightQty) : 0,
          durationDays: Number.isFinite(m.durationDays) && m.durationDays > 0 ? m.durationDays : 0,
          foodTiming: ['before_food', 'after_food', 'with_food', 'bedtime', 'anytime'].includes(
            m.foodTiming,
          )
            ? m.foodTiming
            : 'after_food',
          unclearFlag: Boolean(m.unclearFlag) || !m.strength || !m.durationDays,
          unclearReason: m.unclearReason || '',
        }))
      : [],
  };
}

export async function runCareCopilotChat(params: {
  question: string;
  language: 'en' | 'hi' | 'gu';
  patientContext: string;
  history: Array<{ role: string; content: string }>;
}): Promise<{ reply: string; safetyWarning: string }> {
  const ai = getClient();
  const langName =
    params.language === 'gu'
      ? 'Gujarati (ગુજરાતી script, very simple rural-friendly words)'
      : params.language === 'hi'
        ? 'Hindi (हिन्दी script, very simple rural-friendly words)'
        : 'Simple clear English suitable for older adults';

  const systemInstruction =
    `You are MediBridge Care Copilot, a warm, empathetic rural medication education assistant.\n` +
    `Respond in: ${langName}.\n` +
    `Use ONLY the patient's pharmacist-approved medication schedule and verified general reference facts.\n` +
    `STRICT SAFETY RULES:\n` +
    `1. NEVER prescribe new medication.\n` +
    `2. NEVER change, increase, decrease, or recommend stopping a prescribed dose.\n` +
    `3. NEVER invent medication instructions or recommend substitutions without a doctor or pharmacist.\n` +
    `4. NEVER diagnose a medical condition.\n` +
    `5. NEVER declare any reported symptom harmless—always advise contacting a doctor or pharmacist for symptoms, and advise immediate emergency care for chest pain, breathing trouble, fainting, severe swelling, slurred speech, or severe bleeding.\n` +
    `Keep sentences short, calm, clear, and easy to read aloud via voice.\n` +
    `Verified Patient Context:\n${params.patientContext}`;

  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Patient' : 'Copilot'}: ${h.content}`)
    .join('\n');

  const prompt = recentHistory
    ? `Recent conversation:\n${recentHistory}\n\nPatient asks: ${params.question}`
    : `Patient asks: ${params.question}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          safetyWarning: {
            type: 'string',
            description: 'Short safety note if symptoms, dosing changes, or substitutions were mentioned; otherwise empty string.',
          },
        },
        required: ['reply', 'safetyWarning'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    reply?: string;
    safetyWarning?: string;
  };
  return {
    reply:
      parsed.reply ||
      'Please check your pharmacist-approved schedule or speak with your local dispensing station pharmacist.',
    safetyWarning: parsed.safetyWarning || '',
  };
}

export async function explainMedicationSimple(params: {
  medicineName: string;
  strength: string;
  dosage: string;
  timeSlot: string;
  foodTiming: string;
  instructions: string;
  language: 'en' | 'hi' | 'gu';
}): Promise<string> {
  const ai = getClient();
  const langName =
    params.language === 'gu'
      ? 'Gujarati (ગુજરાતી script)'
      : params.language === 'hi'
        ? 'Hindi (हिन्दी script)'
        : 'Simple clear English';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      `Explain this pharmacist-approved medicine in ${langName} using 3-4 short, reassuring sentences suitable for an older patient and voice playback. ` +
      'State its general approved purpose, exactly when to take it based ONLY on the given verified schedule, and remind the patient never to change or stop the dose without asking their doctor or pharmacist.',
    input:
      `Medicine: ${params.medicineName} ${params.strength}\n` +
      `Approved dose: ${params.dosage}\n` +
      `Time slot: ${params.timeSlot}\n` +
      `Meal timing: ${params.foodTiming}\n` +
      `Pharmacist instructions: ${params.instructions}`,
    store: false,
  });

  return (
    interaction.output_text?.trim() ||
    `${params.medicineName} ${params.strength}: Take ${params.dosage} in the ${params.timeSlot}. Please follow your pharmacist's label.`
  );
}

export interface SymptomTriageResult {
  isRedFlag: boolean;
  urgency: 'urgent' | 'high' | 'routine';
  summary: string;
  emergencyGuidance: string;
  escalationReason: string;
}

export async function triageSymptomReportWithGemini(params: {
  symptomTitle: string;
  description: string;
  severity: string;
  medicationName: string;
  language: 'en' | 'hi' | 'gu';
}): Promise<SymptomTriageResult> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are a safety-first clinical intake assistant. You do NOT diagnose and NEVER declare a symptom harmless. ' +
      'Identify whether the patient-reported symptom description could represent a concerning or red-flag symptom that warrants human doctor review or urgent emergency care. ' +
      'Err strongly on the side of caution for chest pain, shortness of breath, swelling of face/lips/tongue, fainting, confusion, slurred speech, severe dizziness, bleeding, very high fever, severe allergic reactions, or severe vomiting/diarrhea.',
    input:
      `Patient medication context: ${params.medicationName || 'Not specified'}\n` +
      `Reported severity: ${params.severity}\n` +
      `Symptom title: ${params.symptomTitle}\n` +
      `Description: ${params.description}\n` +
      `Preferred language code for emergencyGuidance: ${params.language}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          isRedFlag: { type: 'boolean' },
          urgency: { type: 'string', enum: ['urgent', 'high', 'routine'] },
          summary: { type: 'string' },
          emergencyGuidance: { type: 'string' },
          escalationReason: { type: 'string' },
        },
        required: ['isRedFlag', 'urgency', 'summary', 'emergencyGuidance', 'escalationReason'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<SymptomTriageResult>;
  return {
    isRedFlag: Boolean(parsed.isRedFlag),
    urgency:
      parsed.urgency === 'urgent' || parsed.urgency === 'high' || parsed.urgency === 'routine'
        ? parsed.urgency
        : 'routine',
    summary:
      parsed.summary ||
      'Symptom report recorded for human clinical review. A doctor will evaluate this report.',
    emergencyGuidance: parsed.emergencyGuidance || '',
    escalationReason: parsed.escalationReason || '',
  };
}
