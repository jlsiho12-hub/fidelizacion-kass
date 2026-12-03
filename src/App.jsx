import React, { useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import CustomerCardView from './components/CustomerCardView';
import CustomerRegisterModal from './components/CustomerRegisterModal';
import AdminDashboard from './components/admin/AdminDashboard';
import AdminLoginGate from './components/admin/AdminLoginGate';

export default function App() {
  const [settings, setSettings] = useState(null);
  const [currentCustomer, setCurrentCustomer] = useState(null);
  const [isAdminView, setIsAdminView] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [initialRefCode, setInitialRefCode] = useState('');

  // 1. Cargar configuración pública del negocio
  const fetchSettings = async () => {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      setSettings(data);
    } catch (err) {
      console.error('Error fetching settings:', err);
    }
  };

  // 2. Verificar ruta (/admin independiente vs vista cliente) y sesión segura
  useEffect(() => {
    const initApp = async () => {
      await fetchSettings();

      const urlParams = new URLSearchParams(window.location.search);
      const pathname = window.location.pathname;

      const cardParam = urlParams.get('card') || urlParams.get('code');
      const refParam = urlParams.get('ref');

      // El panel administrativo solo existe en la ruta dedicada /admin
      if (pathname.startsWith('/admin')) {
        setIsAdminView(true);
        document.title = 'Kass Admin PRO - Panel de Control';
        const manifestLink = document.querySelector('link[rel="manifest"]');
        if (manifestLink) manifestLink.setAttribute('href', '/admin-manifest.json');
        const iconLink = document.querySelector('link[rel="icon"]');
        if (iconLink) iconLink.setAttribute('href', '/admin-icon-192.png?v=4');
        const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
        if (appleIcon) appleIcon.setAttribute('href', '/admin-icon-512.png?v=4');
        const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
        if (appleTitle) appleTitle.setAttribute('content', 'Kass Admin');
        try {
          const authRes = await fetch('/api/admin/session', { credentials: 'include' });
          setIsAdminAuthenticated(authRes.ok);
        } catch {
          setIsAdminAuthenticated(false);
        }
        setLoading(false);
        return;
      }

      if (refParam) {
        setInitialRefCode(refParam.toUpperCase());
      }

      // Cargar tarjeta del cliente guardado o por parámetro
      const savedCode = cardParam || localStorage.getItem('kassmoda_customer_code') || localStorage.getItem('casmoda_customer_code');
      if (savedCode) {
        try {
          const res = await fetch(`/api/customers/${encodeURIComponent(savedCode)}`);
          if (res.ok) {
            const cust = await res.json();
            setCurrentCustomer(cust);
          }
        } catch (e) {
          console.error(e);
        }
      }

      setLoading(false);
    };

    initApp();
  }, []);

  // Guardar cliente listo y persistir en el celular
  const handleCustomerReady = (customer) => {
    setCurrentCustomer(customer);
    if (customer?.customer_code) {
      localStorage.setItem('kassmoda_customer_code', customer.customer_code);
    }
  };

  // Cambiar cliente
  const handleSwitchCustomer = () => {
    localStorage.removeItem('kassmoda_customer_code');
    localStorage.removeItem('casmoda_customer_code');
    setCurrentCustomer(null);
  };

  // Refrescar datos del cliente actual
  const handleRefreshCustomer = async () => {
    if (!currentCustomer?.customer_code) return;
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(currentCustomer.customer_code)}`);
      if (res.ok) {
        const data = await res.json();
        setCurrentCustomer(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Guardar configuración (Admin autenticado)
  const handleSaveSettings = async (newSettings) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(newSettings)
    });
    if (res.status === 401) {
      setIsAdminAuthenticated(false);
      throw new Error('Sesión expirada. Inicia sesión nuevamente.');
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      throw new Error(errBody?.error || `Error al guardar (${res.status})`);
    }
    const data = await res.json();
    setSettings(data);
    return data;
  };

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
    setIsAdminAuthenticated(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 text-pink-500 animate-spin" />
          <span className="font-serif text-lg tracking-wide">Cargando Kass moda y estilo...</span>
        </div>
      </div>
    );
  }

  // VISTA ADMINISTRADOR / DUEÑO (Completamente separada y protegida por sesión criptográfica)
  if (isAdminView) {
    if (!isAdminAuthenticated) {
      return (
        <AdminLoginGate
          settings={settings}
          onLoginSuccess={() => setIsAdminAuthenticated(true)}
        />
      );
    }

    return (
      <AdminDashboard
        settings={settings}
        onSaveSettings={handleSaveSettings}
        onLogout={handleAdminLogout}
      />
    );
  }

  // VISTA CLIENTE (100% aislada: sin enlaces, botones ni referencias al panel administrativo)
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-pink-500">
      <main className="flex-1">
        {currentCustomer ? (
          <CustomerCardView
            customer={currentCustomer}
            settings={settings}
            onRefreshCustomer={handleRefreshCustomer}
            onSwitchCustomer={handleSwitchCustomer}
          />
        ) : (
          <CustomerRegisterModal
            settings={settings}
            initialReferralCode={initialRefCode}
            onCustomerReady={handleCustomerReady}
          />
        )}
      </main>
    </div>
  );
}
