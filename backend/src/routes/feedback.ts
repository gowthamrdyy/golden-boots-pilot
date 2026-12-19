import { Router } from 'express';
import { z } from 'zod';
import {
  runProgressAgent,
  submitBookingFeedback,
} from '../agents/progressAgent.js';
import type { AppEnv } from '../config/env.js';
import type { GoldenBootsDb } from '../db/index.js';
import { getActorContext } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

export function createFeedbackRouter(db: GoldenBootsDb, appEnv: AppEnv): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      const actor = getActorContext(req);
      if (actor.role !== 'admin') {
        const requestBody = z.record(z.string(), z.unknown()).parse(req.body ?? {});
        const bookingId = typeof requestBody.booking_id === 'string' ? requestBody.booking_id : '';
        const booking = await db.bookings.getById(bookingId);
        const player = booking ? await db.players.getById(booking.player_id) : null;
        if (actor.role !== 'parent' || !actor.actorId || !player || player.parent_id !== actor.actorId) {
          throw new HttpError(403, 'FORBIDDEN_FEEDBACK', 'Only the parent linked to this booking can submit feedback');
        }
        req.body = { ...requestBody, parent_id: actor.actorId };
      }
      const { feedback, booking } = await submitBookingFeedback(db, req.body);
      const progressResult = await runProgressAgent(db, appEnv, {
        feedbackId: feedback.feedback_id,
      });

      res.status(201).json({
        ok: true,
        data: {
          feedback,
          booking,
          progress_agent: progressResult,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
