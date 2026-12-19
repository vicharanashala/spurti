import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSocket, onNotification, onBadgeEarned } from '../lib/socket.js';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    const onNotify = (payload) => {
      setNotifications((prev) => [...prev, { ...payload, id: Date.now() + Math.random() }]);
    };
    const onBadge = (payload) => {
      setNotifications((prev) => [
        ...prev,
        {
          id: Date.now() + Math.random(),
          kind: 'badge:earned',
          title: payload.badge?.title ?? 'Badge Earned',
          body: payload.badge?.detail ?? 'You earned a new badge!',
          data: { courseId: payload.courseId, achId: payload.badge?.achId, icon: payload.badge?.icon },
          ts: payload.ts,
        },
      ]);
    };

    onNotification(onNotify);
    onBadgeEarned(onBadge);

    return () => {
      const s = getSocket();
      s?.off('notification', onNotify);
      s?.off('badge:earned', onBadge);
    };
  }, []);

  const ack = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return <NotificationContext.Provider value={{ notifications, ack }}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationContext);
}
