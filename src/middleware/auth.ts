import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/security.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  email: string;
  role: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  preferredLanguage: string;
  isDemo: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    // 1. Custom HMAC session token (email/password or demo login)
    if (token.startsWith('gs_')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
        return;
      }
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          role: users.role,
          fullName: users.fullName,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          preferredLanguage: users.preferredLanguage,
          isDemo: users.isDemo,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      const user = rows[0];
      if (!user || !user.isActive) {
        res.status(401).json({ error: 'Account not found or inactive.' });
        return;
      }
      req.authUser = {
        id: user.id,
        uid: user.uid,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        phone: user.phone || '',
        avatarUrl: user.avatarUrl || '',
        preferredLanguage: user.preferredLanguage,
        isDemo: user.isDemo,
      };
      next();
      return;
    }

    // 2. Firebase Auth ID Token (Google Sign-In)
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const uid = decoded.uid;
    const displayName = decoded.name || email.split('@')[0] || 'Care Member';

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    let dbUser = existing[0];
    if (!dbUser && email) {
      const byEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (byEmail[0]) {
        const [updated] = await db
          .update(users)
          .set({ uid, updatedAt: new Date() })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        dbUser = updated;
      }
    }

    if (!dbUser) {
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: email || `${uid}@firebase.local`,
          role: 'patient',
          fullName: displayName,
          avatarUrl: decoded.picture || '',
          preferredLanguage: 'en',
          isDemo: false,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: email || `${uid}@firebase.local`, updatedAt: new Date() },
        })
        .returning();
      dbUser = created;
    }

    if (!dbUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated.' });
      return;
    }

    req.authUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      role: dbUser.role,
      fullName: dbUser.fullName,
      phone: dbUser.phone || '',
      avatarUrl: dbUser.avatarUrl || '',
      preferredLanguage: dbUser.preferredLanguage,
      isDemo: dbUser.isDemo,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Invalid authentication credentials.' });
  }
}

export function requireRole(...allowedRoles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role) && req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
