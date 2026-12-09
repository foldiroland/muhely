import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:5000/api', // Cseréld le a saját backend címedre!
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatikus token csatolás minden kéréshez
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
