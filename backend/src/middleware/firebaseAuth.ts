import type { GoldenBootsDb } from '../db/index.js';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './errorHandler.js';

export type FirebaseActorRole = 'parent' | 'tutor' | 'student' | 'admin';
export interface VerifiedActor { role: FirebaseActorRole; actorId: string | undefined; uid: string; }
const verifiedActors = new WeakMap<Request, VerifiedActor>();

export function getVerifiedActor(req: Request): VerifiedActor | undefined {
  return verifiedActors.get(req);
}

export function firebaseAuthMiddleware(auth: Auth, db: GoldenBootsDb) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    // Health and signed webhook endpoints have their own access controls.
    if (req.path === '/health' || req.path.startsWith('/webhooks/') ||
        req.path === '/coach-assessment/submission') {
      next();
      return;
    }
    try {
      const authorization = req.header('authorization') ?? '';
      const match = /^Bearer\s+(.+)$/i.exec(authorization);
      if (!match?.[1]) throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue');
      const decoded = await auth.verifyIdToken(match[1], true);
      const actor = actorFromClaims(decoded);
      if (actor.actorId && actor.role !== 'admin') {
        const email = decoded.email?.trim().toLowerCase();
        let eligible = false;
        if (actor.role === 'parent') {
          const parent = await db.parents.getById(actor.actorId);
          eligible = parent?.account_status === 'ACTIVE' && parent.parent_email.toLowerCase() === email;
        } else if (actor.role === 'tutor') {
          const tutor = await db.tutors.getById(actor.actorId);
          eligible = tutor?.active_status === 'ACTIVE' && tutor.tutor_email.toLowerCase() === email;
        } else {
          const player = await db.players.getById(actor.actorId);
          eligible = player?.profile_status === 'ACTIVE' && player.consent_status === 'GRANTED' &&
            (await db.parents.getById(player.parent_id))?.account_status === 'ACTIVE';
        }
        if (!eligible) throw new HttpError(403, 'ACCOUNT_INACTIVE', 'Contact the academy to review your account.');
      }
      verifiedActors.set(req, actor);
      next();
    } catch (error) {
      if (error instanceof HttpError || (error instanceof Error && /RESOURCE_EXHAUSTED|quota exceeded/i.test(error.message))) next(error);
      else next(new HttpError(401, 'AUTH_INVALID', 'Your Firebase session is invalid or expired'));
    }
  };
}

function actorFromClaims(decoded: DecodedIdToken): VerifiedActor {
  const claims = JSON.parse(JSON.stringify(decoded)) as Record<string, unknown>;
  const roleValue = claims.app_role ?? claims.role;
  if (roleValue !== 'parent' && roleValue !== 'tutor' && roleValue !== 'student' && roleValue !== 'admin') {
    throw new HttpError(403, 'ROLE_NOT_ASSIGNED', 'Your account does not have an app role assigned');
  }
  const actorValue = claims.actor_id ?? claims.actorId;
  const actorId = typeof actorValue === 'string' && actorValue.trim() ? actorValue.trim() : undefined;
  if (roleValue !== 'admin' && !actorId) {
    throw new HttpError(403, 'ACTOR_NOT_LINKED', 'Your account is not linked to an academy record');
  }
  return { role: roleValue, actorId, uid: decoded.uid };
}
