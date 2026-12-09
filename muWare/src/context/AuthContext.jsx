import { createContext, useState, useContext } from 'react';
import api from '../api/axios';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(localStorage.getItem('token') || null);

  const login = async (email, password) => {
    const response = await api.post('/login', { email, password });
    const receivedToken = response.data.token;
    localStorage.setItem('token', receivedToken);
    setToken(receivedToken);
  };

  const register = async (username, email, password) => {
    await api.post('/register', { username, email, password });
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
  };

  return (
    <AuthContext.Provider value={{ token, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
