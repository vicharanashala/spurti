import { createContext, useContext } from 'react';

const NotificationContext = createContext(null);

export const useNotifications = () => useContext(NotificationContext);