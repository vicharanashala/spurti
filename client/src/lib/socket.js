import { io } from 'socket.io-client';
import { tokenStore } from './api.js';

let socket = null;
const MAX_RETRIES = 3;

export function connectSocket() {
  if (socket) return socket;

  const token = tokenStore.access;
  if (!token) return null;

  socket = io({
    transports: ['websocket', 'polling'],
    auth: { token },
    reconnectionAttempts: MAX_RETRIES,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    console.log('[socket] connected', socket.id);
  });

  socket.on('disconnect', (reason) => {
    console.log('[socket] disconnected:', reason);
  });

  socket.on('connect_error', (err) => {
    console.error('[socket] connect error:', err.message);
  });

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

// Room-room emitters (client-requested subscription)
export function joinCourse(courseId) {
  const s = getSocket();
  if (s && typeof courseId === 'string') s.emit('course:join', courseId);
}

export function leaveCourse(courseId) {
  const s = getSocket();
  if (s && typeof courseId === 'string') s.emit('course:leave', courseId);
}

// Event listeners
export function onSpChanged(cb) {
  const s = getSocket();
  if (s) s.on('sp:changed', cb);
  return () => s?.off('sp:changed', cb);
}

export function onSpAwarded(cb) {
  const s = getSocket();
  if (s) s.on('sp:awarded', cb);
  return () => s?.off('sp:awarded', cb);
}

export function onRedemption(cb) {
  const s = getSocket();
  if (s) s.on('reward:redeemed', cb);
  return () => s?.off('reward:redeemed', cb);
}

export function onLeaderboardReset(cb) {
  const s = getSocket();
  if (s) s.on('leaderboard:reset', cb);
  return () => s?.off('leaderboard:reset', cb);
}

export function onSeasonEnd(cb) {
  const s = getSocket();
  if (s) s.on('leaderboard:season-end', cb);
  return () => s?.off('leaderboard:season-end', cb);
}

export function onNotification(cb) {
  const s = getSocket();
  if (s) s.on('notification', cb);
  return () => s?.off('notification', cb);
}

export function getSocket() {
  return socket;
}