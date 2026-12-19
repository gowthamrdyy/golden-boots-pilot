import { Router } from 'express';
import { registerParentAndPlayer, runProfileAgent } from '../agents/profileAgent.js';
import type { AppEnv } from '../config/env.js';
import type { GoldenBootsDb } from '../db/index.js';
import { assertAdminActor, assertPlayerReadAccess, getActorContext } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

export function createPlayersRouter(db: GoldenBootsDb, appEnv: AppEnv): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const actor = getActorContext(req);
      let players = await db.players.list();
      if (actor.role === 'parent') {
        players = players.filter((player) => player.parent_id === actor.actorId);
      } else if (actor.role === 'student') {
        players = players.filter((player) => player.player_id === actor.actorId);
      } else if (actor.role === 'tutor') {
        const bookings = await db.bookings.listByTutorId(actor.actorId ?? '');
        const assigned = new Set(bookings.filter((booking) =>
          ['CONFIRMED', 'RESCHEDULED', 'COMPLETED'].includes(booking.booking_status),
        ).map((booking) => booking.player_id));
        players = players.filter((player) => assigned.has(player.player_id));
      }
      res.json({
        ok: true,
        data: players,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const playerId = req.params.id;
      const actor = getActorContext(req);
      await assertPlayerReadAccess(db, actor, playerId, { allowAssignedTutor: true });

      const player = await db.players.getById(playerId);
      if (!player) {
        throw new HttpError(404, 'PLAYER_NOT_FOUND', `Player "${playerId}" was not found`);
      }

      if (actor.role === 'tutor') {
        res.json({
          ok: true,
          data: {
            player: {
              player_id: player.player_id,
              first_name: player.first_name,
              grade: player.grade,
              weak_subjects: player.weak_subjects,
            },
            parent: null,
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (actor.role === 'student') {
        res.json({
          ok: true,
          data: {
            player: {
              player_id: player.player_id,
              first_name: player.first_name,
              grade: player.grade,
              football_level: player.football_level,
              training_slots: player.training_slots,
              weak_subjects: player.weak_subjects,
              strong_subjects: player.strong_subjects,
            },
            parent: null,
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const parent = await db.parents.getById(player.parent_id);

      res.json({
        ok: true,
        data: {
          player,
          parent: parent
            ? {
                parent_id: parent.parent_id,
                parent_name: parent.parent_name,
                consent_timestamp: parent.consent_timestamp,
                consent_version: parent.consent_version,
                account_status: parent.account_status,
              }
            : null,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      if (appEnv.AUTH_MODE === 'firebase') {
        const actor = getActorContext(req);
        if (actor.role === 'parent' && actor.actorId) {
          const owner = await db.parents.getById(actor.actorId);
          if (!owner || (await db.parents.findByEmail(owner.parent_email))?.parent_id !== actor.actorId)
            throw new HttpError(403, 'INVALID_PARENT', 'Contact the academy.');
          req.body = {...(req.body as Record<string, unknown>), parent_email: owner.parent_email, parent_name: owner.parent_name};
        } else assertAdminActor(req);
      }
      const { parent, player } = await registerParentAndPlayer(db, req.body);
      const profileResult = await runProfileAgent(db, appEnv, {
        playerId: player.player_id,
      });

      res.status(201).json({
        ok: true,
        data: {
          parent: {
            parent_id: parent.parent_id,
            parent_name: parent.parent_name,
            consent_timestamp: parent.consent_timestamp,
            consent_version: parent.consent_version,
            account_status: parent.account_status,
          },
          player: profileResult.player,
          profile_agent: profileResult.output ?? null,
          emitted_event: profileResult.emittedEvent ?? null,
          execution_id: profileResult.executionId,
          n8n_dispatched: profileResult.n8nDispatched,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
