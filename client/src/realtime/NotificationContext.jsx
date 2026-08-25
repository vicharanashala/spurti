import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSocket, onNotification } from '../lib/socket.js';

const NotificationContext = createContext(null);

let globalNotifyCb = null;

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    globalNotifyCb = (payload) => {
      setNotifications((prev) => [...prev, { ...payload, id: Date.now() + Math.random() }]);
    };

    onNotification(globalNotifyCb);

    return () => {
      getSocket()?.off('notification', globalNotifyCb);
      globalNotifyCb = null;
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