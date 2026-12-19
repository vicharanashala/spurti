/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import { useEffect, useRef } from 'react';
import { getSocket } from '../lib/socket.js';

// Hook that auto-subscribes to events when the component mounts.
// Returns an unsubscribe function if you need to detach manually.
export function useSocketEvent(event, handler) {
  // Keep the live handler in a ref so the socket listener always invokes the latest closure
  // (e.g. the current courseId/userId) without re-registering on every render.
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const socket = getSocket();
    if (!socket || typeof socket.on !== 'function') return;

    const onEvent = (p) => handlerRef.current?.(p);
    socket.on(event, onEvent);
    return () => {
      socket.off(event, onEvent);
    };
  }, [event]);
}

// Convenience hook for SP changes on a specific course.
export function useSpChanged(courseId, userId, onSuccess) {
  useSocketEvent(
    'sp:changed',
    (payload) => {
      if (payload.courseId === courseId && payload.userId === userId) {
        if (typeof onSuccess === 'function') onSuccess(payload);
      }
    }
  );
}