import { useContext } from 'react';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);