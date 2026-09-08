import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { User } from '../models/User.js';
import { Membership } from '../models/Membership.js';
import { logger } from '../utils/logger.js';

// Single module-scope handle so any controller/service can emit without importing io.
let io = null;

// userId -> Set<socketId> for fast personal-room delivery.
const userSockets = new Map();
// courseId -> Set<socketId> (derived from socket membership; kept for housekeeping).
const courseSockets = new Map();

function track(socket, { userId, courseIds }) {
  if (!userSockets.has(userId)) userSockets.set(userId, new Set());
  userSockets.get(userId).add(socket.id);

  for (const cid of courseIds) {
    if (!courseSockets.has(cid)) courseSockets.set(cid, new Set());
    courseSockets.get(cid).add(socket.id);
  }
}

function untrack(socket) {
  const meta = socket.data;
  if (!meta) return;
  if (meta.userId) {
    const set = userSockets.get(meta.userId);
    if (set) {
      set.delete(socket.id);
      if (!set.size) userSockets.delete(meta.userId);
    }
  }
  for (const cid of meta.courseIds || []) {
    const set = courseSockets.get(cid);
    if (set) {
      set.delete(socket.id);
      if (!set.size) courseSockets.delete(cid);
    }
  }
}

/**
 * Attach Socket.io to an existing HTTP server. Authenticates each connection with the
 * user's JWT access token, then auto-joins:
 *   - a personal room `user:<id>`
 *   - one course room per active membership `course:<id>`
 *
 * Tokens are read from handshake auth first, then query (?token=…), then the Bearer
 * header — so the client can connect with `io(url, { auth: { token } })`.
 */
export function attachIo(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CLIENT_ORIGIN, credentials: true },
    transports: ['websocket', 'polling'],
  });

  // JWT auth gate — runs on every connection.
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token ||
        (socket.handshake.headers.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : null);

      if (!token) return next(new Error('Missing token'));

      let payload;
      try {
        payload = verifyAccessToken(token);
      } catch {
        return next(new Error('Invalid or expired token'));
      }
      if (payload.type !== 'access') return next(new Error('Wrong token type'));

      const user = await User.findById(payload.sub).select('_id name email role isActive').lean();
      if (!user || !user.isActive) return next(new Error('Account not found or inactive'));

      // Pre-resolve course memberships so we can join all rooms at once (no handshake stall
      // when the client later emits `course:join`).
      const memberships = await Membership.find({
        userId: user._id,
        status: 'active',
      })
        .select('courseId')
        .lean();
      const courseIds = memberships.map((m) => m.courseId.toString());

      socket.data.userId = user._id.toString();
      socket.data.user = { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
      socket.data.courseIds = courseIds;
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    const { userId, courseIds } = socket.data;
    track(socket, { userId, courseIds });

    socket.join(`user:${userId}`);
    for (const cid of courseIds) socket.join(`course:${cid}`);

    logger.info?.(`[io] connect uid=${userId} sid=${socket.id} courses=${courseIds.length}`);
    socket.emit('hello', { userId, courseIds, ts: Date.now() });

    // Client can subscribe to a course room explicitly (e.g. after navigating to /courses/:id).
    socket.on('course:join', (courseId) => {
      if (typeof courseId !== 'string' || !courseId) return;
      if (!socket.data.courseIds.includes(courseId)) return;
      socket.join(`course:${courseId}`);
      if (!courseSockets.has(courseId)) courseSockets.set(courseId, new Set());
      courseSockets.get(courseId).add(socket.id);
    });

    socket.on('course:leave', (courseId) => {
      if (typeof courseId !== 'string' || !courseId) return;
      socket.leave(`course:${courseId}`);
      const set = courseSockets.get(courseId);
      if (set) {
        set.delete(socket.id);
        if (!set.size) courseSockets.delete(courseId);
      }
    });

    socket.on('disconnect', () => {
      untrack(socket);
      logger.info?.(`[io] disconnect sid=${socket.id}`);
    });
  });

  return io;
}

/** Lazy access for callers that don't have the handle. Throws if attachIo wasn't called. */
export function getIo() {
  if (!io) throw new Error('Socket.io not initialised — call attachIo(httpServer) during boot');
  return io;
}

// ---- Targeted emitters ----
// All emitters are no-ops when the io handle isn't initialised (e.g. unit tests), so
// domain code can call them unconditionally.

function safe(fn) {
  try {
    fn();
  } catch (err) {
    console.error('[io] emit failed:', err.message);
  }
}

/** A student's balance or level changed. Personal + course room. */
export function emitSpChanged({ courseId, userId, balance, level, reason }) {
  safe(() => {
    const payload = { courseId, userId, balance, level, reason, ts: Date.now() };
    io.to(`user:${userId}`).emit('sp:changed', payload);
    io.to(`course:${courseId}`).emit('sp:changed', payload);
  });
}

/** Award applied — surfaces in live feeds / teacher activity streams. */
export function emitSpAwarded({ courseId, userId, amount, reason, source, type }) {
  safe(() => {
    const payload = { courseId, userId, amount, reason, source, type, ts: Date.now() };
    io.to(`course:${courseId}`).emit('sp:awarded', payload);
    io.to(`user:${userId}`).emit('sp:awarded', payload);
  });
}

/** Leaderboard weekly reset ran — broadcast promote/relegate summary. */
export function emitLeaderboardReset({ courseId, promoted, relegated, weekKey }) {
  safe(() => {
    io.to(`course:${courseId}`).emit('leaderboard:reset', { courseId, promoted, relegated, weekKey, ts: Date.now() });
  });
}

/** Season ended + top-3 rewarded. */
export function emitSeasonEnded({ courseId, seasonKey, rewarded }) {
  safe(() => {
    io.to(`course:${courseId}`).emit('leaderboard:season-end', { courseId, seasonKey, rewarded, ts: Date.now() });
  });
}

/** Generic in-app notification (currently surfaces on the bell icon). */
export function emitNotification({ userId, kind, title, body, data }) {
  safe(() => {
    io.to(`user:${userId}`).emit('notification', { kind, title, body, data, ts: Date.now() });
  });
}

/** Course-scoped chat-style message. */
export function emitCourseActivity({ courseId, event, payload }) {
  safe(() => {
    io.to(`course:${courseId}`).emit('activity', { event, payload, ts: Date.now() });
  });
}

/** Badge earned — personal toast to the student who earned it. */
export function emitBadgeEarned({ courseId, userId, badge }) {
  safe(() => {
    io.to(`user:${userId}`).emit('badge:earned', { courseId, badge, ts: Date.now() });
  });
}

/** New announcement posted — broadcast to the course room. */
export function emitAnnouncementNew({ courseId, announcement }) {
  safe(() => {
    io.to(`course:${courseId}`).emit('announcement:new', { courseId, announcement, ts: Date.now() });
  });
}

// ---- Diagnostics ----

export function realtimeStats() {
  return {
    sockets: io?.engine?.clientsCount ?? 0,
    onlineUsers: userSockets.size,
    activeCourses: courseSockets.size,
  };
}
