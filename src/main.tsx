import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import AdminSetup from './AdminSetup';
import './styles.css';
import './public/site.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname === '/admin-setup' ? <AdminSetup /> : <App />}
  </React.StrictMode>,
);
