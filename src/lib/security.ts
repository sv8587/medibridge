import crypto from 'crypto';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const envSecret = process.env['SESSION_SECRET'];
  if (envSecret && envSecret.trim().length >= 32) return envSecret.trim();

  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('SESSION_SECRET must be configured (at least 32 characters) in production.');
  }

  return EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export interface SessionTokenPayload {
  userId: number;
  email: string;
  role: string;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionTokenPayload, 'exp'>, ttlHours = 24): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  return `gs_${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token.startsWith('gs_')) return null;
  const rest = token.slice(3);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = rest.slice(0, dotIdx);
  const sig = rest.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(body)
    .digest('base64url');
  try {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed || typeof parsed.userId !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export const RED_FLAG_PATTERNS = [
  'chest pain',
  'chest tightness',
  'shortness of breath',
  'difficulty breathing',
  'trouble breathing',
  'cannot breathe',
  'fainting',
  'fainted',
  'unconscious',
  'loss of consciousness',
  'severe dizziness',
  'slurred speech',
  'facial droop',
  'weakness on one side',
  'severe allergic',
  'swelling of face',
  'swelling of lips',
  'swelling of tongue',
  'anaphylaxis',
  'severe bleeding',
  'vomiting blood',
  'black stool',
  'seizure',
  'convulsion',
  'very high fever',
  'confusion',
  'suicidal',
  'self harm',
  'overdose',
  'छाती में दर्द',
  'सांस लेने में तकलीफ',
  'બેભાન',
  'છાતીમાં દુખાવો',
  'શ્વાસ લેવામાં તકલીફ',
];

export function detectRedFlagKeywords(text: string): string[] {
  const lower = text.toLowerCase();
  return RED_FLAG_PATTERNS.filter((kw) => lower.includes(kw.toLowerCase()));
}
