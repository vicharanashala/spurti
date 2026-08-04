import { useEffect } from 'react';
import { getSocket } from './socket.js';

// Hook that auto-subscribes to events when the component mounts.
// Returns an unsubscribe function if you need to detach manually.
export function useSocketEvent(event, handler, deps = []) {
  useEffect(() => {
    const socket = getSocket();
    if (!socket || typeof socket.on !== 'function') return;

    socket.on(event, handler);
    return () => {
      socket.off(event, handler);
    };
  }, deps);
}

// Convenience hook for SP changes on a specific course.
export function useSpChanged(courseId, userId, onSuccess) {
  useSocketEvent(
    'sp:changed',
    (payload) => {
      if (payload.courseId === courseId && payload.userId === userId) {
        if (typeof onSuccess === 'function') onSuccess(payload);
      }
    },
    [courseId, userId],
  );
}