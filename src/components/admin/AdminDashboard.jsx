import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Home, Users, FileText, QrCode, Settings as SettingsIcon, Plus, Search,
  Sparkles, Gift, Check, LogOut, ArrowLeft, Smartphone, ExternalLink,
  ChevronRight, ToggleLeft, ToggleRight, Star, Upload, Save, Eye,
  TrendingUp, UserPlus, Award, ArrowUpRight, Clock, Activity, BarChart3,
  Megaphone, Trash2, Image as ImageIcon, Send, Database, AlertTriangle, Download,
  Bell, CheckCircle2, X, ShieldCheck
} from 'lucide-react';
import CashierScanner from './CashierScanner';
import CustomerManagement from './CustomerManagement';
import StorePoster from './StorePoster';
import CustomerCardView from '../CustomerCardView';
import CustomerRegisterModal from '../CustomerRegisterModal';
import LoyaltyCard from '../LoyaltyCard';
import { POPULAR_STICKER_EMOJIS, compressImageFile } from '../../utils/themeUtils';

const buildFormDataFromSettings = (s) => ({
  name: s?.name || 'Kass moda y estilo',
  slogan: s?.slogan || 'Moda, elegancia y tendencia para ti',
  logo_url: s?.logo_url || '',
  banner_url: s?.banner_url || '',
  phone: s?.phone || '+57 300 000 0000',
  whatsapp: s?.whatsapp || '+57 300 000 0000',
  instagram: s?.instagram || '@kassmodayestilo',
  facebook: s?.facebook || '',
  tiktok: s?.tiktok || '',
  address: s?.address || 'Centro Comercial / Calle Principal',
  primary_color: s?.primary_color || '#121214',
  secondary_color: s?.secondary_color || '#f59e0b',
  sticker_color: s?.sticker_color || '#f59e0b',
  sticker_type: s?.sticker_type || 'check',
  sticker_emoji: s?.sticker_emoji || '👗',
  sticker_image_url: s?.sticker_image_url || '',
  unmarked_stamp_bg: s?.unmarked_stamp_bg || '#09090b',
  stamp_shape: s?.stamp_shape || 'circle',
  unmarked_stamp_style: s?.unmarked_stamp_style || 'dashed_star',
  card_bg_color: s?.card_bg_color || '#121214',
  card_bg_image: s?.card_bg_image || '',
  card_border_glow: s?.card_border_glow || 'gold',
  stamps_target: s?.stamps_target || 10,
  referral_bonus: s?.referral_bonus || 2,
  program_name: s?.program_name || 'Lleva un Premio Gratis',
  reward_description: s?.reward_description || '20% de Descuento en tu próxima prenda',
  how_it_works: s?.how_it_works || 'Junta 10 sellos y reclama tu premio en tienda',
  reward_invitations: s?.reward_invitations !== undefined ? s?.reward_invitations : 1,
  conditions: s?.conditions || 'Por compras mayores a 10.000 pesos en tienda física',
  welcome_title: s?.welcome_title || 'Bienvenida a Kass moda y estilo',
  welcome_subtitle: s?.welcome_subtitle || 'Moda de especialidad y tendencia. Descubre prendas exclusivas y acumula beneficios con cada visita.',
  welcome_btn_text: s?.welcome_btn_text || 'Entrar / Obtener mi tarjeta',
  register_title: s?.register_title || 'Registra tu Tarjeta en 10 segundos',
  register_subtitle: s?.register_subtitle || 'Solo ingresa tu nombre y teléfono. Tu tarjeta quedará guardada en tu celular.',
  register_btn_text: s?.register_btn_text || '¡Listo! Ver mi tarjeta',
  terms: s?.terms || '',
  admin_title: s?.admin_title || 'Admin V2 Pro',
  admin_logo_url: s?.admin_logo_url || '',
  wallet_hero_url: s?.wallet_hero_url || ''
});

export default function AdminDashboard({ settings, onSaveSettings, onLogout }) {
  const [activeMenu, setActiveMenu] = useState('home'); // Iniciar en el Dashboard Glassy V2
  const [pageSubTab, setPageSubTab] = useState('card'); // 'welcome', 'register', 'card'
  const [customerFilter, setCustomerFilter] = useState('all');
  const [topSearch, setTopSearch] = useState('');
  const [stats, setStats] = useState(null);
  const [dbStatus, setDbStatus] = useState(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [pendingReferrals, setPendingReferrals] = useState([]);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [referralActionId, setReferralActionId] = useState(null);
  const [referralFeedback, setReferralFeedback] = useState({ msg: '', err: '' });
  const [showPinModal, setShowPinModal] = useState(false);
  const [showAdminConfigModal, setShowAdminConfigModal] = useState(false);
  const [showAdminInstallModal, setShowAdminInstallModal] = useState(false);
  const [deferredAdminPrompt, setDeferredAdminPrompt] = useState(null);
  const [installTab, setInstallTab] = useState(() =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ? 'ios' : 'android'
  );
  const [pinForm, setPinForm] = useState({ currentPin: '', newPin: '', msg: '', err: '' });

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredAdminPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallAdminApp = async () => {
    if (!deferredAdminPrompt) return;
    deferredAdminPrompt.prompt();
    const { outcome } = await deferredAdminPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredAdminPrompt(null);
      setShowAdminInstallModal(false);
    }
  };

  const navigateToCustomers = (filterKey = 'all') => {
    setCustomerFilter(filterKey);
    setActiveMenu('customers');
  };

  // Form State
  const [formData, setFormData] = useState(() => buildFormDataFromSettings(settings));

  // Promociones State
  const [promos, setPromos] = useState([]);
  const [promoForm, setPromoForm] = useState({ title: '', message: '', image_url: '' });
  const [promoSaving, setPromoSaving] = useState(false);
  const [promoStatus, setPromoStatus] = useState({ msg: '', err: '' });

  // Sincronizar formData cuando settings cargue o se actualice desde el servidor
  useEffect(() => {
    if (settings) {
      setFormData(buildFormDataFromSettings(settings));
    }
  }, [settings]);

  // Cargar estadísticas
  const loadStats = () => {
    fetch('/api/stats', { credentials: 'include' })
      .then(res => {
        if (res.status === 401 && onLogout) {
          onLogout();
          return null;
        }
        return res.json();
      })
      .then(data => { if (data) setStats(data); })
      .catch(console.error);
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    setPinForm(p => ({ ...p, msg: '', err: '' }));
    try {
      const res = await fetch('/api/admin/change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPin: pinForm.currentPin, newPin: pinForm.newPin })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al cambiar PIN');
      setPinForm({ currentPin: '', newPin: '', msg: '¡PIN actualizado con seguridad!', err: '' });
      setTimeout(() => setShowPinModal(false), 1500);
    } catch (err) {
      setPinForm(p => ({ ...p, err: err.message }));
    }
  };

  const loadPromos = () => {
    fetch('/api/promotions')
      .then(res => res.ok ? res.json() : [])
      .then(data => setPromos(Array.isArray(data) ? data : []))
      .catch(console.error);
  };

  const loadDbStatus = () => {
    fetch('/api/admin/db-status', { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data) setDbStatus(data); })
      .catch(console.error);
  };

  const loadPendingReferrals = () => {
    fetch('/api/admin/referrals/pending', { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && Array.isArray(data.pending)) {
          setPendingReferrals(data.pending);
        }
      })
      .catch(console.error);
  };

  const handleApproveReferral = async (item) => {
    setReferralActionId(item.id);
    setReferralFeedback({ msg: '', err: '' });
    try {
      const res = await fetch(`/api/admin/referrals/${item.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo activar el bono');
      const bonus = data.bonusAwarded || item.bonus_amount || 2;
      const refName = data.referrerCustomer?.name || item.referrer?.name || item.referred_by_code;
      setReferralFeedback({
        msg: `¡Activado! +${bonus} sellos acreditados a ${item.name} y +${bonus} a ${refName}.`,
        err: ''
      });
      loadPendingReferrals();
      loadStats();
    } catch (err) {
      setReferralFeedback({ msg: '', err: err.message });
    } finally {
      setReferralActionId(null);
    }
  };

  const handleDismissReferral = async (item) => {
    setReferralActionId(item.id);
    setReferralFeedback({ msg: '', err: '' });
    try {
      const res = await fetch(`/api/admin/referrals/${item.id}/dismiss`, {
        method: 'POST',
        credentials: 'include'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo descartar');
      setReferralFeedback({ msg: `Referido de ${item.name} descartado sin acreditar sellos.`, err: '' });
      loadPendingReferrals();
      loadStats();
    } catch (err) {
      setReferralFeedback({ msg: '', err: err.message });
    } finally {
      setReferralActionId(null);
    }
  };

  const renderPendingReferralsContent = () => (
    <div className="space-y-3">
      {referralFeedback.err && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {referralFeedback.err}
        </div>
      )}
      {referralFeedback.msg && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{referralFeedback.msg}</span>
        </div>
      )}
      {pendingReferrals.length === 0 ? (
        <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
          <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800">Todo al día</p>
          <p className="text-xs text-slate-500">
            No tienes invitados pendientes por comprobar compra o pago.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {pendingReferrals.map((item) => {
            const busy = referralActionId === item.id;
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 text-slate-900"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-950 truncate">{item.name}</span>
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                      Cód. {item.customer_code}
                    </span>
                    {item.has_purchased ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ✅ Compra registrada ({item.purchase_count || 1})
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        ⏳ Esperando compra en tienda
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Tel: <span className="font-medium text-slate-800">{item.phone}</span> · Invitado por{' '}
                    <strong className="text-purple-700">
                      {item.referrer?.name || 'Cliente'} ({item.referred_by_code})
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApproveReferral(item)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{busy ? 'Activando...' : `Confirmar pago y activar +${item.bonus_amount} sellos`}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDismissReferral(item)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const res = await fetch('/api/admin/backup', { credentials: 'include' });
      if (!res.ok) throw new Error('No se pudo generar el respaldo');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kass-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('Error al descargar respaldo: ' + err.message);
    } finally {
      setDownloadingBackup(false);
    }
  };

  useEffect(() => {
    loadStats();
    loadPromos();
    loadDbStatus();
    loadPendingReferrals();
  }, [activeMenu]);

  useEffect(() => {
    const refreshNotifications = () => loadPendingReferrals();
    window.addEventListener('focus', refreshNotifications);
    const timer = setInterval(refreshNotifications, 25000);
    return () => {
      window.removeEventListener('focus', refreshNotifications);
      clearInterval(timer);
    };
  }, []);

  // Guardar cambios ("Publicar cambios")
  const handlePublish = async (e) => {
    e?.preventDefault();
    setSaving(true);
    setSaveSuccess(false);

    try {
      await onSaveSettings(formData);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      loadStats();
    } catch (err) {
      alert('Error al publicar cambios: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e, field) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const isIconOrLogo = ['logo_url', 'admin_logo_url', 'sticker_image_url'].includes(field);
      const maxWidth = isIconOrLogo
        ? 450
        : field === 'wallet_hero_url'
          ? 1032
          : 850;
      const compressed = await compressImageFile(file, maxWidth, 0.80, {
        preferWebp: isIconOrLogo,
        maxBytes: 180000
      });
      setFormData(prev => ({ ...prev, [field]: compressed }));
    } catch (err) {
      console.error('Error al comprimir imagen:', err);
      alert('No se pudo cargar esa imagen. Prueba con una foto JPG o PNG válida.');
    } finally {
      e.target.value = '';
    }
  };

  const handlePromoImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 0.82);
      setPromoForm(prev => ({ ...prev, image_url: compressed }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    if (!promoForm.title.trim() || !promoForm.message.trim()) return;
    setPromoSaving(true);
    setPromoStatus({ msg: '', err: '' });
    try {
      const res = await fetch('/api/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(promoForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo publicar la promoción');
      setPromoForm({ title: '', message: '', image_url: '' });
      setPromoStatus({ msg: '¡Promoción publicada! Todas tus clientas la verán al abrir su tarjeta.', err: '' });
      loadPromos();
      setTimeout(() => setPromoStatus({ msg: '', err: '' }), 4000);
    } catch (err) {
      setPromoStatus({ msg: '', err: err.message });
    } finally {
      setPromoSaving(false);
    }
  };

  const handleDeletePromo = async (id) => {
    try {
      const res = await fetch(`/api/promotions/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        setPromos(prev => prev.filter(p => p.id !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-[#071520] bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-[#143d52]/70 via-[#0a1d2c] to-[#050c14] text-slate-900 flex font-sans antialiased relative overflow-hidden">
      {/* Orbes de luz atmosférica animada detrás del cristal */}
      <motion.div
        animate={{ x: [0, 30, 0], y: [0, -20, 0], opacity: [0.35, 0.55, 0.35] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="w-[460px] h-[460px] rounded-full bg-cyan-500/20 blur-[120px] fixed -top-24 -left-24 pointer-events-none"
      />
      <motion.div
        animate={{ x: [0, -25, 0], y: [0, 25, 0], opacity: [0.3, 0.5, 0.3] }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        className="w-[500px] h-[500px] rounded-full bg-purple-600/20 blur-[130px] fixed -bottom-32 right-0 pointer-events-none"
      />

      {/* 1. SIDEBAR FLOTANTE GLASSY V2 (Oculto en móvil, reemplazado por barra inferior) */}
      <aside className="hidden md:flex w-64 m-3 rounded-3xl glass-panel text-white flex-col justify-between shrink-0 p-4 relative z-20">
        <div className="space-y-5">
          {/* Logo y Nombre del Panel + Tuerquita de Configuración */}
          <div className="flex items-center justify-between gap-2 px-2 py-3 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              {(formData.admin_logo_url || formData.logo_url) ? (
                <img
                  src={formData.admin_logo_url || formData.logo_url}
                  alt="Logo"
                  className="w-10 h-10 rounded-2xl object-cover bg-black border border-white/25 shadow-lg shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400/25 to-purple-500/25 border border-white/25 flex items-center justify-center font-bold text-amber-300 shadow-inner shrink-0">
                  {(formData.name || 'KM').substring(0, 2).toUpperCase()}
                </div>
              )}
              <div className="truncate">
                <h2 className="font-bold text-sm text-white truncate">{formData.name}</h2>
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 block truncate">
                  {formData.admin_title || 'Admin V2 Pro'}
                </span>
              </div>
            </div>
            <motion.button
              whileHover={{ rotate: 45, scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              type="button"
              onClick={() => setShowAdminConfigModal(true)}
              title="Configurar logo y título del panel"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/75 hover:text-white border border-white/15 shrink-0 transition-colors"
            >
              <SettingsIcon className="w-4 h-4" />
            </motion.button>
          </div>

          {/* Menú Agrupado con layoutId animado */}
          <nav className="space-y-4">
            <div>
              <span className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-white/35 block mb-1.5">
                Centro de Control
              </span>
              <div className="space-y-1">
                {[
                  { id: 'home', label: 'Métricas & Ritmo', icon: BarChart3, color: 'text-amber-300', badge: null },
                  { id: 'customers', label: 'Clientes', icon: Users, color: 'text-cyan-300', badge: stats?.totalCustomers },
                  { id: 'mypage', label: 'Mi página & Tarjeta', icon: FileText, color: 'text-purple-300', badge: null },
                  { id: 'poster', label: 'QR de unión', icon: QrCode, color: 'text-emerald-300', badge: null },
                  { id: 'promos', label: 'Promociones', icon: Megaphone, color: 'text-pink-300', badge: promos.length || null }
                ].map(item => {
                  const Icon = item.icon;
                  const isActive = activeMenu === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      whileHover={{ x: 3 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => setActiveMenu(item.id)}
                      className={`relative w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold transition-colors ${
                        isActive ? 'text-white' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeNavPill"
                          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                          className="absolute inset-0 rounded-2xl bg-white/15 border border-white/25 shadow-lg shadow-black/20"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${item.color}`} />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== null && item.badge !== undefined && (
                        <span className="relative z-10 text-[10px] font-black px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/15">
                          {item.badge}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </nav>
        </div>

        {/* Botón inferior: "+ Marcar sello" + Seguridad */}
        <div className="space-y-3 pt-4 border-t border-white/10">
          <motion.button
            whileHover={{ scale: 1.03, y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveMenu('scanner')}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-purple-600 to-pink-500 text-white font-extrabold text-xs shadow-lg shadow-purple-900/40 flex items-center justify-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>+ Marcar sello</span>
          </motion.button>

          <div className="flex items-center justify-between px-2 text-[11px] text-white/50">
            <button onClick={() => setShowPinModal(true)} className="hover:text-amber-300 transition-colors">Cambiar PIN</button>
            <button onClick={onLogout} className="hover:text-rose-400 transition-colors">Cerrar sesión</button>
          </div>
        </div>
      </aside>

      {/* 2. COLUMNA DERECHA: TOP BAR FLOTANTE + CONTENIDO ANIMADO */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Floating Glass Bar */}
        <header className="mx-3 mt-3 px-4 py-2.5 rounded-full glass-pill flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3.5 top-2.5" />
            <input
              type="text"
              value={topSearch}
              onChange={(e) => {
                setTopSearch(e.target.value);
                if (activeMenu !== 'customers' && e.target.value.trim()) {
                  setActiveMenu('customers');
                }
              }}
              placeholder="Buscar clienta, teléfono o código (ej. 1937)..."
              className="w-full bg-white/10 border border-white/15 rounded-full py-1.5 pl-9 pr-4 text-xs text-white placeholder-white/40 focus:outline-none focus:border-cyan-400/60 transition-all"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {dbStatus?.persistent && (
              <span
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold"
                title={dbStatus.label}
              >
                <Database className="w-3 h-3" />
                <span>
                  {dbStatus.provider === 'firebase'
                    ? 'Firebase Nube'
                    : dbStatus.provider === 'turso'
                      ? 'BD Nube Segura'
                      : 'BD Local'}
                </span>
              </span>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Club Activo</span>
            </span>

            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => {
                loadPendingReferrals();
                setShowNotifDrawer(true);
              }}
              className={`relative px-3 py-1.5 rounded-full border text-[11px] font-bold flex items-center gap-1.5 transition-colors ${
                pendingReferrals.length > 0
                  ? 'bg-pink-500/25 hover:bg-pink-500/35 border-pink-400/50 text-pink-100'
                  : 'bg-white/15 hover:bg-white/25 border-white/20 text-white'
              }`}
              title="Notificaciones de referidos por confirmar"
            >
              <Bell className={`w-3.5 h-3.5 ${pendingReferrals.length > 0 ? 'text-amber-300 animate-bounce' : 'text-white/80'}`} />
              <span className="hidden md:inline">Notificaciones</span>
              {pendingReferrals.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-pink-500 text-white text-[10px] font-black leading-none shadow-sm">
                  {pendingReferrals.length}
                </span>
              )}
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => setShowAdminInstallModal(true)}
              className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors"
              title="Instalar Panel Admin en tu celular"
            >
              <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
              <span className="hidden sm:inline">Instalar App</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setActiveMenu('scanner')}
              className="px-3.5 py-1.5 rounded-full bg-white text-slate-950 text-[11px] font-extrabold shadow-sm flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Caja</span>
            </motion.button>
          </div>
        </header>

        {/* ALERTA DE PERSISTENCIA SI CORRE EN /tmp TEMPORAL DE VERCEL */}
        {dbStatus && !dbStatus.persistent && (
          <div className="mx-3 mt-2.5 px-4 py-2.5 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs flex items-center justify-between gap-3 shadow-lg">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>Alerta:</strong> Base de datos en modo temporal (/tmp). Los clientes y cambios pueden perderse al reiniciar Vercel. Configura{' '}
                <code className="bg-black/40 px-1 py-0.5 rounded text-amber-200">FIREBASE_SERVICE_ACCOUNT_JSON</code> en Vercel para activar Firebase Firestore (ver guía en{' '}
                <code className="bg-black/40 px-1 py-0.5 rounded text-amber-200">BITACORA_DESPLIEGUE_NUEVOS_NEGOCIOS.txt</code>).
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={downloadingBackup}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-[11px] flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingBackup ? 'Descargando...' : 'Respaldo JSON'}</span>
            </button>
          </div>
        )}

        {/* ÁREA PRINCIPAL CON TRANSICIONES ANIMADAS */}
        <main className="flex-1 flex overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeMenu}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex-1 flex w-full"
            >
        {/* ================= SECCIÓN MI PÁGINA (BIENVENIDA / REGISTRO / TARJETA) ================= */}
        {activeMenu === 'mypage' && (
          <div className="flex-1 flex flex-col xl:flex-row p-6 xl:p-8 gap-8 max-w-7xl mx-auto w-full">
            {/* Panel Central con Formulario */}
            <div className="flex-1 bg-white/95 backdrop-blur-xl rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/40 space-y-6">
              {/* Encabezado: "Mi página • Publicada" y Pestañas: 1 Bienvenida | 2 Registro | 3 Tarjeta */}
              <div className="border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2 mb-3">
                  <h1 className="font-bold text-xl text-slate-900">Mi página</h1>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                    • Publicada
                  </span>
                </div>

                {/* Sub-Pestañas: 1 Bienvenida | 2 Registro | 3 Tarjeta */}
                <div className="flex gap-2">
                  {[
                    { id: 'welcome', num: '1', label: 'Bienvenida' },
                    { id: 'register', num: '2', label: 'Registro' },
                    { id: 'card', num: '3', label: 'Tarjeta' }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setPageSubTab(tab.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        pageSubTab === tab.id
                          ? 'bg-[#121214] text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span className="opacity-60">{tab.num}.</span>
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* CONTENIDO VARIABLE SEGÚN LA PESTAÑA SELECCIONADA */}
              <form onSubmit={handlePublish} className="space-y-5">
                {/* PESTAÑA 1: BIENVENIDA (Landing de entrada que ve la clienta) */}
                {pageSubTab === 'welcome' && (
                  <div className="space-y-4 animate-in fade-in">
                    <div className="p-3.5 rounded-2xl bg-purple-50 text-purple-900 border border-purple-200 text-xs">
                      <strong>👋 Pantalla de Bienvenida:</strong> Es lo primero que ve tu clienta al escanear el QR en tu tienda antes de entrar a su tarjeta.
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Título de Bienvenida</label>
                      <input
                        type="text"
                        value={formData.welcome_title}
                        onChange={(e) => setFormData(prev => ({ ...prev, welcome_title: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                        placeholder="Bienvenida a Kass moda y estilo"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Mensaje / Slogan de Entrada</label>
                      <textarea
                        rows={3}
                        value={formData.welcome_subtitle}
                        onChange={(e) => setFormData(prev => ({ ...prev, welcome_subtitle: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600 resize-none"
                        placeholder="Moda de especialidad y tendencia. Descubre prendas exclusivas y acumula beneficios."
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Texto del Botón de Entrada</label>
                      <input
                        type="text"
                        value={formData.welcome_btn_text}
                        onChange={(e) => setFormData(prev => ({ ...prev, welcome_btn_text: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                        placeholder="Entrar / Obtener mi tarjeta"
                      />
                    </div>

                    {/* Portada y Logo 100% editables */}
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-700">Foto de Portada</label>
                          {formData.banner_url && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, banner_url: '' }))}
                              className="text-[10px] font-bold text-rose-600 hover:underline"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                        {formData.banner_url && (
                          <img src={formData.banner_url} alt="Portada" className="w-full h-16 object-cover rounded-xl" />
                        )}
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-purple-600 text-slate-700 text-xs font-bold transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Cambiar Portada</span>
                          <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'banner_url')} className="hidden" />
                        </label>
                      </div>

                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-700">Logo / Perfil</label>
                          {formData.logo_url && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, logo_url: '' }))}
                              className="text-[10px] font-bold text-rose-600 hover:underline"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                        {formData.logo_url && (
                          <img src={formData.logo_url} alt="Logo" className="w-12 h-12 object-cover rounded-2xl mx-auto border border-slate-200" />
                        )}
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-purple-600 text-slate-700 text-xs font-bold transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Cambiar Logo</span>
                          <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'logo_url')} className="hidden" />
                        </label>
                      </div>
                    </div>

                    {/* Perfil tipo X/Instagram: Nombre, Slogan y Redes Sociales */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Perfil del Negocio &amp; Redes Sociales
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">Nombre de la Tienda</label>
                          <input
                            type="text"
                            value={formData.name}
                            onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="Kass moda y estilo"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">Slogan / Biografía del Perfil</label>
                          <input
                            type="text"
                            value={formData.slogan}
                            onChange={(e) => setFormData(prev => ({ ...prev, slogan: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="Moda, elegancia y tendencia para ti"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">WhatsApp (Número o Link)</label>
                          <input
                            type="text"
                            value={formData.whatsapp}
                            onChange={(e) => setFormData(prev => ({ ...prev, whatsapp: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="+57 300 000 0000"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">Instagram (@usuario o Link)</label>
                          <input
                            type="text"
                            value={formData.instagram}
                            onChange={(e) => setFormData(prev => ({ ...prev, instagram: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="@kassmodayestilo"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">Facebook (Página o Link)</label>
                          <input
                            type="text"
                            value={formData.facebook}
                            onChange={(e) => setFormData(prev => ({ ...prev, facebook: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="https://facebook.com/kassmoda"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">TikTok (@usuario o Link)</label>
                          <input
                            type="text"
                            value={formData.tiktok}
                            onChange={(e) => setFormData(prev => ({ ...prev, tiktok: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                            placeholder="@kassmodayestilo"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* PESTAÑA 2: REGISTRO (Formulario rápido de cliente) */}
                {pageSubTab === 'register' && (
                  <div className="space-y-4 animate-in fade-in">
                    <div className="p-3.5 rounded-2xl bg-purple-50 text-purple-900 border border-purple-200 text-xs">
                      <strong>📝 Pantalla de Registro:</strong> Se abre cuando la clienta toca el botón "Entrar". Solo le pide su Nombre y WhatsApp una sola vez.
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Título del Registro</label>
                      <input
                        type="text"
                        value={formData.register_title}
                        onChange={(e) => setFormData(prev => ({ ...prev, register_title: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                        placeholder="Registra tu Tarjeta en 10 segundos"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Subtítulo Explicativo</label>
                      <textarea
                        rows={2}
                        value={formData.register_subtitle}
                        onChange={(e) => setFormData(prev => ({ ...prev, register_subtitle: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600 resize-none"
                        placeholder="Solo ingresa tu nombre y teléfono. Tu tarjeta quedará guardada en tu celular."
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1.5">Texto del Botón de Confirmación</label>
                      <input
                        type="text"
                        value={formData.register_btn_text}
                        onChange={(e) => setFormData(prev => ({ ...prev, register_btn_text: e.target.value }))}
                        className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                        placeholder="¡Listo! Ver mi tarjeta"
                      />
                    </div>
                  </div>
                )}

                {/* PESTAÑA 3: TARJETA & GRAN SUITE DE PERSONALIZACIÓN */}
                {pageSubTab === 'card' && (
                  <div className="space-y-6 animate-in fade-in">
                    {/* SECCIÓN A: REGLAS DEL PROGRAMA Y PREMIOS */}
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <Gift className="w-4 h-4 text-purple-600" />
                        <h4 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                          1. Reglas del Programa & Recompensas
                        </h4>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Nombre del programa</label>
                        <input
                          type="text"
                          value={formData.program_name}
                          onChange={(e) => setFormData(prev => ({ ...prev, program_name: e.target.value }))}
                          className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                          placeholder="Lleva un Premio Gratis"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Premio que se gana el cliente</label>
                        <input
                          type="text"
                          value={formData.reward_description}
                          onChange={(e) => setFormData(prev => ({ ...prev, reward_description: e.target.value }))}
                          className="w-full bg-white border border-purple-500 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-100"
                          placeholder="20% de Descuento en tu próxima prenda"
                        />
                      </div>

                      {/* Sellos para ganar (- 10 + con estrellitas) */}
                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Sellos necesarios para ganar</label>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white shadow-xs">
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, stamps_target: Math.max(3, prev.stamps_target - 1) }))}
                              className="px-3.5 py-2 hover:bg-slate-100 text-slate-700 font-bold"
                            >
                              -
                            </button>
                            <span className="px-4 py-2 text-xs font-bold text-slate-900 min-w-[35px] text-center">
                              {formData.stamps_target}
                            </span>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, stamps_target: Math.min(20, prev.stamps_target + 1) }))}
                              className="px-3.5 py-2 hover:bg-slate-100 text-slate-700 font-bold"
                            >
                              +
                            </button>
                          </div>
                          <div className="flex items-center gap-1 text-amber-400">
                            {Array.from({ length: Math.min(10, formData.stamps_target) }).map((_, i) => (
                              <Star key={i} className="w-3.5 h-3.5 fill-amber-400" />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Cómo funciona</label>
                        <input
                          type="text"
                          value={formData.how_it_works}
                          onChange={(e) => setFormData(prev => ({ ...prev, how_it_works: e.target.value }))}
                          className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                          placeholder="Junta 10 sellos y reclama tu premio"
                        />
                      </div>

                      {/* Premiar invitaciones (Switch toggle) */}
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">Premiar invitaciones (Referidos 2x2)</span>
                            <span className="text-[11px] text-slate-500">Máximo 5 invitados por cliente al mes</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, reward_invitations: prev.reward_invitations ? 0 : 1 }))}
                            className="text-purple-600 focus:outline-none"
                          >
                            {formData.reward_invitations ? (
                              <ToggleRight className="w-8 h-8 fill-purple-600 text-purple-600" />
                            ) : (
                              <ToggleLeft className="w-8 h-8 text-slate-300" />
                            )}
                          </button>
                        </div>

                        {formData.reward_invitations === 1 && (
                          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                            <span className="text-xs text-slate-700 font-medium">Sellos de regalo por invitada:</span>
                            <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-white">
                              <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, referral_bonus: Math.max(1, prev.referral_bonus - 1) }))}
                                className="px-3 py-1.5 hover:bg-slate-100 text-slate-700 font-bold"
                              >
                                -
                              </button>
                              <span className="px-3 py-1.5 text-xs font-bold text-slate-900">
                                {formData.referral_bonus}
                              </span>
                              <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, referral_bonus: Math.min(5, prev.referral_bonus + 1) }))}
                                className="px-3 py-1.5 hover:bg-slate-100 text-slate-700 font-bold"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* SECCIÓN B: PERSONALIZACIÓN DEL STICKER / SELLO */}
                    <div className="space-y-4 pt-2">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <Sparkles className="w-4 h-4 text-purple-600" />
                        <h4 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                          2. Personalización de los Stickers (Sellos)
                        </h4>
                      </div>

                      {/* Tipo de Sticker */}
                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-2">Tipo de Sticker al Marcarse</label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            { id: 'image', label: 'Logo PNG / Foto', icon: '🏷️' },
                            { id: 'emoji', label: 'Emoji Moda', icon: '👗' },
                            { id: 'check', label: 'Check Clásico', icon: '✔️' },
                            { id: 'star', label: 'Estrella Joya', icon: '⭐' }
                          ].map(t => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, sticker_type: t.id }))}
                              className={`p-3 rounded-2xl border text-center transition-all ${
                                formData.sticker_type === t.id
                                  ? 'bg-purple-50 border-purple-600 text-purple-950 font-black shadow-sm ring-1 ring-purple-500'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="text-xl block mb-1">{t.icon}</span>
                              <span className="text-[11px] block">{t.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Si el tipo es Logo PNG / Imagen */}
                      {formData.sticker_type === 'image' && (
                        <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-3 animate-in fade-in">
                          <label className="text-xs font-bold text-purple-950 block">Imagen PNG / Logo para el Sticker</label>
                          <div className="flex flex-wrap items-center gap-3">
                            {formData.sticker_image_url ? (
                              <div className="w-12 h-12 rounded-full p-1 bg-white border border-purple-300 shadow-sm flex items-center justify-center overflow-hidden">
                                <img src={formData.sticker_image_url} alt="Sticker Logo" className="w-full h-full object-contain" />
                              </div>
                            ) : formData.logo_url ? (
                              <div className="w-12 h-12 rounded-full p-1 bg-white border border-purple-300 shadow-sm flex items-center justify-center overflow-hidden">
                                <img src={formData.logo_url} alt="Logo" className="w-full h-full object-contain" />
                              </div>
                            ) : null}

                            <label className="cursor-pointer px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all">
                              <Upload className="w-3.5 h-3.5" />
                              <span>Subir Imagen PNG</span>
                              <input 
                                type="file" 
                                accept="image/png,image/jpeg,image/webp" 
                                onChange={(e) => handleFileUpload(e, 'sticker_image_url')} 
                                className="hidden" 
                              />
                            </label>

                            {formData.logo_url && (
                              <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, sticker_image_url: prev.logo_url }))}
                                className="px-3.5 py-2 rounded-xl bg-white border border-purple-300 text-purple-700 text-xs font-bold hover:bg-purple-100 transition-colors"
                              >
                                Usar Logo de la Tienda
                              </button>
                            )}
                          </div>
                          <span className="text-[11px] text-purple-600 block">
                            Recomendado: Archivo PNG transparente para un acabado impecable sobre la tarjeta.
                          </span>
                        </div>
                      )}

                      {/* Si el tipo es Emoji */}
                      {formData.sticker_type === 'emoji' && (
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 animate-in fade-in">
                          <label className="text-xs font-bold text-slate-700 block">Selecciona un Emoji de Moda</label>
                          <div className="flex flex-wrap gap-2">
                            {POPULAR_STICKER_EMOJIS.map(item => (
                              <button
                                key={item.emoji}
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, sticker_emoji: item.emoji }))}
                                className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center transition-all ${
                                  formData.sticker_emoji === item.emoji
                                    ? 'bg-purple-600 text-white shadow-md scale-110'
                                    : 'bg-white border border-slate-200 hover:bg-slate-100'
                                }`}
                                title={item.label}
                              >
                                {item.emoji}
                              </button>
                            ))}
                          </div>
                          <div className="pt-2 flex items-center gap-2">
                            <span className="text-xs text-slate-500 font-medium">O escribe otro:</span>
                            <input
                              type="text"
                              maxLength={3}
                              value={formData.sticker_emoji}
                              onChange={(e) => setFormData(prev => ({ ...prev, sticker_emoji: e.target.value }))}
                              className="w-14 bg-white border border-slate-300 rounded-xl py-1 px-2 text-center text-lg font-bold"
                            />
                          </div>
                        </div>
                      )}

                      {/* Color del Sticker */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-slate-700">Color de Fondo del Sticker al Marcarse</label>
                          <span className="font-mono text-xs font-bold text-slate-500 uppercase">{formData.sticker_color}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {[
                            { color: '#f59e0b', label: 'Oro' },
                            { color: '#ec4899', label: 'Fucsia' },
                            { color: '#f43f5e', label: 'Rosa' },
                            { color: '#8b5cf6', label: 'Violeta' },
                            { color: '#10b981', label: 'Esmeralda' },
                            { color: '#06b6d4', label: 'Turquesa' },
                            { color: '#18181b', label: 'Negro' },
                            { color: '#ffffff', label: 'Blanco' }
                          ].map(c => (
                            <button
                              key={c.color}
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, sticker_color: c.color }))}
                              className={`w-8 h-8 rounded-full border-2 transition-transform shadow-xs ${
                                formData.sticker_color === c.color ? 'scale-125 border-purple-600 ring-2 ring-purple-300' : 'border-slate-300 hover:scale-110'
                              }`}
                              style={{ backgroundColor: c.color }}
                              title={c.label}
                            />
                          ))}
                          <label className="cursor-pointer w-8 h-8 rounded-full border-2 border-dashed border-slate-400 hover:border-purple-600 flex items-center justify-center text-slate-400 text-xs font-bold" title="Color personalizado">
                            +
                            <input 
                              type="color" 
                              value={formData.sticker_color} 
                              onChange={(e) => setFormData(prev => ({ ...prev, sticker_color: e.target.value }))} 
                              className="sr-only" 
                            />
                          </label>
                        </div>
                      </div>

                      {/* Color de Fondo del Sticker SIN Marcar (Inactivo) */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-slate-700">Color de Fondo del Sticker Sin Marcar (Inactivo)</label>
                          <span className="font-mono text-xs font-bold text-slate-500 uppercase">{formData.unmarked_stamp_bg}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {[
                            { color: '#09090b', label: 'Negro Satinado' },
                            { color: '#1f1b24', label: 'Ciruela Oscuro' },
                            { color: '#1e293b', label: 'Azul Pizarra' },
                            { color: '#292018', label: 'Bronce Oscuro' },
                            { color: '#27272a', label: 'Gris Grafito' },
                            { color: '#3b0764', label: 'Púrpura Oscuro' }
                          ].map(c => (
                            <button
                              key={c.color}
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, unmarked_stamp_bg: c.color }))}
                              className={`w-8 h-8 rounded-full border-2 transition-transform shadow-xs ${
                                formData.unmarked_stamp_bg === c.color ? 'scale-125 border-purple-600 ring-2 ring-purple-300' : 'border-slate-300 hover:scale-110'
                              }`}
                              style={{ backgroundColor: c.color }}
                              title={c.label}
                            />
                          ))}
                          <label className="cursor-pointer w-8 h-8 rounded-full border-2 border-dashed border-slate-400 hover:border-purple-600 flex items-center justify-center text-slate-400 text-xs font-bold" title="Color inactivo personalizado">
                            +
                            <input
                              type="color"
                              value={formData.unmarked_stamp_bg?.startsWith('#') ? formData.unmarked_stamp_bg : '#09090b'}
                              onChange={(e) => setFormData(prev => ({ ...prev, unmarked_stamp_bg: e.target.value }))}
                              className="sr-only"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Forma de las Casillas */}
                      <div className="grid grid-cols-2 gap-4 pt-1">
                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1.5">Forma de las Casillas</label>
                          <select
                            value={formData.stamp_shape}
                            onChange={(e) => setFormData(prev => ({ ...prev, stamp_shape: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                          >
                            <option value="circle">Círculo Perfecto</option>
                            <option value="squircle">Squircle (Esquinas Suaves)</option>
                            <option value="diamond">Rombo / Diamante Joya</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1.5">Casillas Pendientes</label>
                          <select
                            value={formData.unmarked_stamp_style}
                            onChange={(e) => setFormData(prev => ({ ...prev, unmarked_stamp_style: e.target.value }))}
                            className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                          >
                            <option value="dashed_star">Estrellita Tenue Punteada</option>
                            <option value="dashed_circle">Círculo Punteado Minimalista</option>
                            <option value="number">Número Sutil (1, 2, 3...)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* SECCIÓN C: PERSONALIZACIÓN DE LA TARJETA */}
                    <div className="space-y-4 pt-2">
                      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <Smartphone className="w-4 h-4 text-purple-600" />
                        <h4 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                          3. Estilo Visual de la Tarjeta
                        </h4>
                      </div>

                      {/* Fondo de la Tarjeta */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-slate-700">Color de Fondo de la Tarjeta</label>
                          <span className="font-mono text-xs font-bold text-slate-500 uppercase">{formData.card_bg_color}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {[
                            { color: '#121214', label: 'Negro Noir' },
                            { color: '#2c0b4d', label: 'Púrpura Velvet' },
                            { color: '#420d18', label: 'Vino Borgoña' },
                            { color: '#032d23', label: 'Verde Joya' },
                            { color: '#0f172a', label: 'Azul Noche' },
                            { color: '#1c1917', label: 'Carbón Mate' }
                          ].map(bg => (
                            <button
                              key={bg.color}
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, card_bg_color: bg.color }))}
                              className={`w-8 h-8 rounded-full border-2 transition-transform shadow-xs ${
                                formData.card_bg_color === bg.color ? 'scale-125 border-purple-600 ring-2 ring-purple-300' : 'border-slate-300 hover:scale-110'
                              }`}
                              style={{ backgroundColor: bg.color }}
                              title={bg.label}
                            />
                          ))}
                          <label className="cursor-pointer w-8 h-8 rounded-full border-2 border-dashed border-slate-400 hover:border-purple-600 flex items-center justify-center text-slate-400 text-xs font-bold" title="Color de tarjeta personalizado">
                            +
                            <input 
                              type="color" 
                              value={formData.card_bg_color} 
                              onChange={(e) => setFormData(prev => ({ ...prev, card_bg_color: e.target.value }))} 
                              className="sr-only" 
                            />
                          </label>
                        </div>
                      </div>

                      {/* Borde & Resplandor (Glow) */}
                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Borde con Resplandor (Glow Ambiental)</label>
                        <select
                          value={formData.card_border_glow}
                          onChange={(e) => setFormData(prev => ({ ...prev, card_border_glow: e.target.value }))}
                          className="w-full bg-white border border-slate-300 rounded-xl py-2 px-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                        >
                          <option value="gold">Oro Real &amp; Brillo Ámbar ✨</option>
                          <option value="pink">Rosa Neón &amp; Fucsia Glamour 🌸</option>
                          <option value="purple">Violeta &amp; Púrpura Luxury 💜</option>
                          <option value="emerald">Verde Esmeralda Joya 💎</option>
                          <option value="none">Sobrio / Borde Tenue sin Brillo</option>
                        </select>
                      </div>

                      {/* Imagen de Fondo Personalizada de la Tarjeta + Prompt Gemini */}
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <label className="text-xs font-bold text-slate-800 block">Imagen de Fondo de la Tarjeta (Opcional)</label>
                            <span className="text-[11px] text-slate-500">Sube tu propio diseño generado en Gemini o Canva.</span>
                          </div>
                          {formData.card_bg_image && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, card_bg_image: '' }))}
                              className="text-[11px] font-bold text-rose-600 hover:underline"
                            >
                              Quitar fondo
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          {formData.card_bg_image && (
                            <img src={formData.card_bg_image} alt="Fondo" className="w-12 h-16 object-cover rounded-xl border border-slate-300" />
                          )}
                          <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:border-purple-600 text-slate-700 text-xs font-bold transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Subir Imagen de Fondo</span>
                            <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'card_bg_image')} className="hidden" />
                          </label>
                        </div>
                        <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 text-[11px] text-purple-950 space-y-1">
                          <span className="font-bold block">💡 Prompt ideal para generar tu fondo en Gemini sin tapar los sellos:</span>
                          <p className="italic text-purple-800 select-all">
                            "Diseña un fondo vertical (3:4) para tarjeta digital de fidelidad estilo lujo minimalista, en negro satinado con cintas o detalles dorados solo en las esquinas y bordes exteriores, dejando todo el centro oscuro, liso y sin texto ni códigos QR para mantener alta legibilidad."
                          </p>
                        </div>
                      </div>

                      {/* Banner Exclusivo para Google Wallet */}
                      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <label className="text-xs font-bold text-slate-800 block">Banner Exclusivo Google Wallet (Opcional)</label>
                            <span className="text-[11px] text-slate-500">Imagen horizontal recomendada (1032×336 px) para el pase nativo en Android.</span>
                          </div>
                          {formData.wallet_hero_url && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, wallet_hero_url: '' }))}
                              className="text-[11px] font-bold text-rose-600 hover:underline shrink-0"
                            >
                              Quitar banner
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          {formData.wallet_hero_url && (
                            <img src={formData.wallet_hero_url} alt="Banner Google Wallet" className="w-28 h-10 object-cover rounded-xl border border-slate-300" />
                          )}
                          <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:border-purple-600 text-slate-700 text-xs font-bold transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Subir Banner Google Wallet</span>
                            <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'wallet_hero_url')} className="hidden" />
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">Términos y Condiciones</label>
                        <input
                          type="text"
                          value={formData.conditions}
                          onChange={(e) => setFormData(prev => ({ ...prev, conditions: e.target.value }))}
                          className="w-full bg-white border border-slate-300 rounded-xl py-2.5 px-3.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                          placeholder="Por compras mayores a 10.000 pesos en tienda física"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Botones inferiores: Descartar & Publicar cambios */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800"
                  >
                    Descartar
                  </button>

                  <div className="flex items-center gap-3">
                    {saveSuccess && (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <Check className="w-4 h-4" /> ¡Publicado!
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-6 py-3 rounded-2xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-bold text-xs shadow-lg shadow-purple-900/20 transition-all active:scale-95 disabled:opacity-50"
                    >
                      {saving ? 'Publicando...' : 'Publicar cambios'}
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* Panel Derecho: SIMULADOR DE IPHONE REALISTA (Cambia de vista según la pestaña activa!) */}
            <div className="w-full xl:w-[380px] shrink-0 space-y-3">
              <div className="flex items-center justify-between px-3 py-2 rounded-full glass-pill">
                <span className="text-xs font-bold text-white/80 uppercase tracking-wider flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-purple-400" />
                  <span>Así lo ve tu cliente ({pageSubTab === 'welcome' ? 'Bienvenida' : pageSubTab === 'register' ? 'Registro' : 'Tarjeta'})</span>
                </span>
                <a
                  href="/"
                  target="_blank"
                  className="text-xs font-bold text-purple-300 hover:text-white flex items-center gap-1 transition-colors"
                >
                  <span>Abrir web</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Marco de iPhone */}
              <div className="w-[360px] mx-auto rounded-[48px] bg-black p-3.5 shadow-2xl border-[6px] border-[#27272a] relative overflow-hidden">
                {/* Dynamic Island */}
                <div className="absolute top-5 left-1/2 -translate-x-1/2 w-28 h-6 bg-black rounded-full z-30 flex items-center justify-between px-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-900" />
                  <div className="w-2.5 h-2.5 rounded-full bg-slate-800/80" />
                </div>

                {/* Contenido móvil sincronizado con la sub-pestaña */}
                <div className="rounded-[36px] overflow-hidden bg-[#f8f9fa] max-h-[660px] overflow-y-auto">
                  {pageSubTab === 'welcome' && (
                    <CustomerRegisterModal
                      settings={formData}
                      onCustomerReady={() => setPageSubTab('card')}
                    />
                  )}

                  {pageSubTab === 'register' && (
                    <div className="p-5 bg-white min-h-[500px] flex flex-col justify-center space-y-4">
                      <div className="w-16 h-16 rounded-3xl bg-[#121214] flex items-center justify-center font-bold text-amber-300 text-xl mx-auto shadow-md">
                        KM
                      </div>
                      <h3 className="font-bold text-lg text-slate-900 text-center">{formData.register_title}</h3>
                      <p className="text-xs text-slate-500 text-center">{formData.register_subtitle}</p>
                      <div className="space-y-3 pt-2">
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-400">Nombre Completo</div>
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-400">Teléfono / WhatsApp</div>
                        <button className="w-full py-3 rounded-xl bg-[#7c3aed] text-white font-bold text-xs shadow-md">
                          {formData.register_btn_text}
                        </button>
                      </div>
                    </div>
                  )}

                  {pageSubTab === 'card' && (
                    <CustomerCardView
                      settings={formData}
                      customer={{
                        name: 'Valentina',
                        customer_code: '1937',
                        current_stamps: 3,
                        total_stamps_earned: 3
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= SECCIÓN MÉTRICAS & GRÁFICAS (GLASSY DASHBOARD V2) ================= */}
        {activeMenu === 'home' && stats && (
          <div className="p-6 sm:p-8 max-w-6xl mx-auto w-full space-y-7 relative">
            {/* Top Floating Pill Header */}
            <div className="glass-pill rounded-full px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <div>
                  <h1 className="font-bold text-base sm:text-lg text-white leading-tight">
                    Métricas & Rendimiento del Club
                  </h1>
                  <p className="text-[11px] text-white/60">
                    Monitorea el crecimiento de tus clientas, retención y sellos otorgados en tiempo real.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-white/10 text-amber-300 border border-white/15 self-start sm:self-auto">
                ✨ Kass Moda Analytics
              </span>
            </div>

            {/* 4 Tarjetas StatsCard estilo Glassy Dashboard V2 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <motion.div
                whileHover={{ y: -5, scale: 1.01 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="glass-card p-6 rounded-2xl relative overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white/60">Total Clientes</p>
                    <h2 className="text-3xl font-bold text-white mt-1">{stats.totalCustomers}</h2>
                    <p className="flex items-center gap-1 text-xs text-emerald-400 mt-2 font-semibold">
                      <ArrowUpRight className="w-4 h-4" />
                      <span>Activos en tienda</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/30 to-pink-500/20 border border-white/20 flex items-center justify-center text-white">
                    <Users className="w-5 h-5" />
                  </div>
                </div>
              </motion.div>

              <motion.div
                whileHover={{ y: -5, scale: 1.01 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="glass-card p-6 rounded-2xl relative overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white/60">Sellos Otorgados</p>
                    <h2 className="text-3xl font-bold text-white mt-1">{stats.totalStampsGiven}</h2>
                    <p className="flex items-center gap-1 text-xs text-purple-300 mt-2 font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Compras registradas</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/30 to-indigo-500/20 border border-white/20 flex items-center justify-center text-purple-300">
                    <Sparkles className="w-5 h-5" />
                  </div>
                </div>
              </motion.div>

              <motion.div
                whileHover={{ y: -5, scale: 1.01 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="glass-card p-6 rounded-2xl relative overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white/60">Premios Listos</p>
                    <h2 className="text-3xl font-bold text-amber-300 mt-1">{stats.readyToRedeem}</h2>
                    <p className="flex items-center gap-1 text-xs text-amber-300/90 mt-2 font-semibold">
                      <Gift className="w-3.5 h-3.5" />
                      <span>Para reclamar</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/30 to-orange-500/20 border border-white/20 flex items-center justify-center text-amber-300">
                    <Gift className="w-5 h-5" />
                  </div>
                </div>
              </motion.div>

              <motion.div
                whileHover={{ y: -5, scale: 1.01 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                className="glass-card p-6 rounded-2xl relative overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white/60">Premios Entregados</p>
                    <h2 className="text-3xl font-bold text-emerald-400 mt-1">{stats.totalRedemptions}</h2>
                    <p className="flex items-center gap-1 text-xs text-emerald-400 mt-2 font-semibold">
                      <ArrowUpRight className="w-4 h-4" />
                      <span>Ciclos completos</span>
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/30 to-teal-500/20 border border-white/20 flex items-center justify-center text-emerald-300">
                    <Award className="w-5 h-5" />
                  </div>
                </div>
              </motion.div>
            </div>

            {/* ================= BLOQUE 1: RITMO DE CLIENTAS (RETENCIÓN) ================= */}
            <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200/80 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                    <Activity className="w-5 h-5 text-purple-600" />
                    <span>Quién viene y quién dejó de venir - Ritmo de clientas</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Clasificación inteligente según el tiempo promedio entre visitas y compras de cada clienta.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                    {stats.retention_metrics?.total || stats.totalCustomers} clientas analizadas
                  </span>
                </div>
              </div>

              {/* Barras de Progreso con conteo exacto de cada categoría */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* 1. Nuevos */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:bg-slate-100/60 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                      <span className="font-bold text-slate-800">Nuevos</span>
                      <span className="text-[10px] text-slate-400">1 visita (&lt;30 días)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-slate-900 text-sm">
                        {stats.retention_metrics?.counts?.new || 0}
                      </span>
                      <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.new || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200/80 overflow-hidden">
                    <div 
                      className="h-full bg-blue-500 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.new || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Registrados o primera compra reciente</span>
                    <button 
                      onClick={() => navigateToCustomers('new')}
                      className="text-blue-600 font-bold hover:underline"
                    >
                      Ver clientas →
                    </button>
                  </div>
                </div>

                {/* 2. Fieles */}
                <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 space-y-2 hover:bg-emerald-50 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                      <span className="font-bold text-emerald-950">Fieles</span>
                      <span className="text-[10px] text-emerald-600">5+ visitas regulares</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-emerald-900 text-sm">
                        {stats.retention_metrics?.counts?.loyal || 0}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.loyal || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.loyal || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-emerald-700/80">
                    <span>Visitan dentro de su ritmo habitual</span>
                    <button 
                      onClick={() => navigateToCustomers('loyal')}
                      className="text-emerald-700 font-bold hover:underline"
                    >
                      Ver clientas →
                    </button>
                  </div>
                </div>

                {/* 3. Regulares */}
                <div className="p-4 rounded-2xl bg-purple-50/50 border border-purple-200/80 space-y-2 hover:bg-purple-50 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block" />
                      <span className="font-bold text-purple-950">Regulares</span>
                      <span className="text-[10px] text-purple-600">2 a 4 visitas constantes</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-purple-900 text-sm">
                        {stats.retention_metrics?.counts?.regular || 0}
                      </span>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.regular || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-purple-100 overflow-hidden">
                    <div 
                      className="h-full bg-purple-500 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.regular || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-purple-700/80">
                    <span>Frecuencia constante y activa</span>
                    <button 
                      onClick={() => navigateToCustomers('regular')}
                      className="text-purple-700 font-bold hover:underline"
                    >
                      Ver clientas →
                    </button>
                  </div>
                </div>

                {/* 4. Atrasados (En riesgo) */}
                <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2 hover:bg-amber-50 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                      <span className="font-bold text-amber-950">Atrasados (En riesgo)</span>
                      <span className="text-[10px] text-amber-600">&gt;1.5x ritmo (+14 días)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-amber-900 text-sm">
                        {stats.retention_metrics?.counts?.at_risk || 0}
                      </span>
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.at_risk || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-amber-100 overflow-hidden">
                    <div 
                      className="h-full bg-amber-500 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.at_risk || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-amber-800">
                    <span>Han tardado más de lo habitual en regresar</span>
                    <button 
                      onClick={() => navigateToCustomers('at_risk')}
                      className="text-amber-700 font-bold hover:underline flex items-center gap-1"
                    >
                      <span>Rescatar</span> →
                    </button>
                  </div>
                </div>

                {/* 5. Dormidos (Inactivos) */}
                <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2 hover:bg-rose-50 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                      <span className="font-bold text-rose-950">Dormidos (Inactivos)</span>
                      <span className="text-[10px] text-rose-600">&gt;3x ritmo o +60 días</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-rose-900 text-sm">
                        {stats.retention_metrics?.counts?.dormant || 0}
                      </span>
                      <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.dormant || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-rose-100 overflow-hidden">
                    <div 
                      className="h-full bg-rose-500 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.dormant || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-rose-800">
                    <span>Llevan mucho tiempo sin visitarnos</span>
                    <button 
                      onClick={() => navigateToCustomers('dormant')}
                      className="text-rose-700 font-bold hover:underline flex items-center gap-1"
                    >
                      <span>Reactivar por WhatsApp</span> →
                    </button>
                  </div>
                </div>

                {/* 6. No regresaron */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 hover:bg-slate-100/60 transition-colors">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
                      <span className="font-bold text-slate-800">No regresaron</span>
                      <span className="text-[10px] text-slate-400">1 visita (&gt;90 días)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-slate-900 text-sm">
                        {stats.retention_metrics?.counts?.lost || 0}
                      </span>
                      <span className="text-[10px] font-bold text-slate-600 bg-slate-200 px-1.5 py-0.5 rounded">
                        {stats.retention_metrics?.percentages?.lost || 0}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div 
                      className="h-full bg-slate-400 rounded-full transition-all duration-700" 
                      style={{ width: `${stats.retention_metrics?.percentages?.lost || 0}%` }} 
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Vinieron una sola vez hace más de 3 meses</span>
                    <button 
                      onClick={() => navigateToCustomers('all')}
                      className="text-slate-600 font-bold hover:underline"
                    >
                      Ver todos →
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ================= BLOQUE 2: MAPA DE CALOR SEMANAL (HEATMAP) ================= */}
            <div className="bg-white p-6 sm:p-7 rounded-3xl border border-slate-200/80 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                    <Clock className="w-5 h-5 text-indigo-600" />
                    <span>Mapa de Calor Semanal - Afluencia de Clientas</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Distribución de visitas y compras registradas por día de la semana y franja horaria.
                  </p>
                </div>
              </div>

              {/* Banner Explicativo: La hora con más visitas */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/30 flex items-center justify-center font-bold text-lg shrink-0">
                    🔥
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-black tracking-widest text-indigo-300 block">
                      HORA PICO DETECTADA
                    </span>
                    <h4 className="font-extrabold text-sm sm:text-base text-white">
                      La hora con más visitas: {stats.heatmap_analytics?.peak?.dayName || 'Sábado'} a las {stats.heatmap_analytics?.peak?.hourLabel || '16:00'}
                    </h4>
                  </div>
                </div>
                <div className="text-right sm:border-l sm:border-white/10 sm:pl-4">
                  <span className="text-xs text-indigo-200 font-semibold block">Volumen registrado</span>
                  <span className="font-black text-amber-300 text-lg">
                    {stats.heatmap_analytics?.peak?.count || 7} compras
                  </span>
                </div>
              </div>

              {/* Matriz del Mapa de Calor */}
              <div className="overflow-x-auto pb-2">
                <div className="min-w-[650px] space-y-1.5">
                  {/* Encabezado de Horas (8:00 a 21:00) */}
                  <div className="grid grid-cols-[80px_repeat(14,minmax(0,1fr))] gap-1 text-[10px] font-bold text-slate-400 text-center pb-1">
                    <div className="text-left pl-1">Día / Hora</div>
                    {[8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(h => (
                      <div key={h} className="truncate">{h}h</div>
                    ))}
                  </div>

                  {/* Filas por Día (Lunes a Domingo) */}
                  {['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((dayName, dayIndex) => {
                    const hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
                    return (
                      <div key={dayName} className="grid grid-cols-[80px_repeat(14,minmax(0,1fr))] gap-1 items-center">
                        {/* Nombre del Día */}
                        <div className="text-xs font-bold text-slate-700 truncate pr-2">
                          {dayName}
                        </div>

                        {/* Celdas por hora */}
                        {hours.map(hour => {
                          const cell = stats.heatmap_analytics?.heatmapData?.find(
                            c => c.dayIndex === dayIndex && c.hour === hour
                          );
                          const count = cell?.count || 0;
                          const intensity = cell?.intensity || 0;

                          // Color según intensidad azul/índigo
                          let cellStyle = 'bg-slate-50 text-slate-300 border border-slate-100';
                          if (intensity > 0.75) {
                            cellStyle = 'bg-indigo-600 text-white font-black shadow-sm ring-1 ring-indigo-400';
                          } else if (intensity > 0.45) {
                            cellStyle = 'bg-indigo-400 text-white font-bold';
                          } else if (intensity > 0.2) {
                            cellStyle = 'bg-indigo-200 text-indigo-900 font-semibold';
                          } else if (intensity > 0) {
                            cellStyle = 'bg-blue-100 text-blue-800 font-medium';
                          }

                          return (
                            <div
                              key={hour}
                              title={`${dayName} ${hour}:00 - ${count} compras registradas`}
                              className={`h-8 rounded-lg flex items-center justify-center text-xs transition-all duration-200 hover:scale-105 cursor-pointer ${cellStyle}`}
                            >
                              {count > 0 ? count : ''}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Leyenda de Intensidad */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                <span className="font-semibold">Leyenda de afluencia:</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">Menos</span>
                  <div className="w-5 h-5 rounded bg-slate-100 border border-slate-200 text-center text-[10px] leading-5 text-slate-400">0</div>
                  <div className="w-5 h-5 rounded bg-blue-100 text-blue-800 text-center text-[10px] leading-5 font-bold">1</div>
                  <div className="w-5 h-5 rounded bg-indigo-200 text-indigo-900 text-center text-[10px] leading-5 font-bold">3</div>
                  <div className="w-5 h-5 rounded bg-indigo-400 text-white text-center text-[10px] leading-5 font-bold">5</div>
                  <div className="w-5 h-5 rounded bg-indigo-600 text-white text-center text-[10px] leading-5 font-black">7+</div>
                  <span className="text-[10px] text-indigo-600 font-bold ml-1">Pico</span>
                </div>
              </div>
            </div>

            {/* ================= BLOQUE 3: PROGRAMA DE REFERIDOS & NOTIFICACIONES ================= */}
            <div className="space-y-4">
              <div className="bg-gradient-to-br from-[#121214] to-slate-900 text-white p-6 sm:p-7 rounded-3xl shadow-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-5">
                <div className="space-y-1.5 max-w-xl">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-pink-400 block">
                    PROGRAMA DE REFERIDOS 2x2
                  </span>
                  <h3 className="font-bold text-lg text-white leading-tight">
                    Invitados por recomendación y validación de pago
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Cuando un invitado se registra con código, llega como notificación pendiente. Al comprobar que realmente pagó su compra en tienda, activas +{formData.referral_bonus || 2} sellos para quien invitó y +{formData.referral_bonus || 2} para el invitado.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {pendingReferrals.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowNotifDrawer(true)}
                      className="text-center bg-pink-500/20 hover:bg-pink-500/30 p-4 rounded-2xl border border-pink-400/40 transition-colors"
                    >
                      <div className="text-3xl font-black text-pink-300">
                        {pendingReferrals.length}
                      </div>
                      <span className="text-[11px] text-pink-100 font-bold block mt-0.5">
                        por confirmar
                      </span>
                    </button>
                  )}
                  <div className="text-center sm:text-right bg-white/5 p-4 rounded-2xl border border-white/10">
                    <div className="text-4xl font-black text-amber-300">
                      {stats.totalReferrals || 0}
                    </div>
                    <span className="text-xs text-slate-300 font-medium block mt-0.5">
                      referidos aprobados
                    </span>
                  </div>
                </div>
              </div>

              {(pendingReferrals.length > 0 || referralFeedback.msg || referralFeedback.err) && (
                <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-base text-slate-900 leading-tight">
                          Notificaciones: Referidos por verificar pago ({pendingReferrals.length})
                        </h4>
                        <p className="text-xs text-slate-500">
                          Comprueba el pago del invitado para acreditar los +{formData.referral_bonus || 2} sellos a ambos.
                        </p>
                      </div>
                    </div>
                  </div>
                  {renderPendingReferralsContent()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= SECCIÓN CLIENTES ================= */}
        {activeMenu === 'customers' && (
          <div className="p-6 xl:p-8 max-w-6xl mx-auto w-full">
            <CustomerManagement 
              settings={formData} 
              initialFilter={customerFilter}
              externalSearch={topSearch}
              onOpenCashierWithCustomer={() => setActiveMenu('scanner')} 
            />
          </div>
        )}

        {/* ================= SECCIÓN CAJA / MARCAR SELLO ================= */}
        {activeMenu === 'scanner' && (
          <div className="p-6 max-w-xl mx-auto w-full">
            <CashierScanner
              settings={formData}
              onActionSuccess={() => {
                loadStats();
                loadPendingReferrals();
              }}
            />
          </div>
        )}

        {/* ================= SECCIÓN QR DE UNIÓN ================= */}
        {activeMenu === 'poster' && (
          <div className="p-6 max-w-2xl mx-auto w-full">
            <StorePoster settings={formData} />
          </div>
        )}

        {/* ================= SECCIÓN PROMOCIONES Y NOTIFICACIONES ================= */}
        {activeMenu === 'promos' && (
          <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full space-y-6">
            <div className="glass-panel rounded-3xl p-5 sm:p-6 text-white space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-pink-500/20 border border-pink-400/30 flex items-center justify-center text-pink-300">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold">Publicar Promoción / Aviso</h2>
                  <p className="text-xs text-white/65">
                    Llega como aviso destacado y notificación a todas las clientas que tengan su tarjeta.
                  </p>
                </div>
              </div>

              {promoStatus.err && (
                <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-rose-200 text-xs">
                  {promoStatus.err}
                </div>
              )}
              {promoStatus.msg && (
                <div className="p-3 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
                  {promoStatus.msg}
                </div>
              )}

              <form onSubmit={handleCreatePromo} className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-white/80 block mb-1">Título de la Promoción</label>
                    <input
                      type="text"
                      required
                      value={promoForm.title}
                      onChange={e => setPromoForm(p => ({ ...p, title: e.target.value }))}
                      placeholder="Ej. ¡2x1 en Blusas este Fin de Semana!"
                      className="w-full bg-white/10 border border-white/20 rounded-xl py-2.5 px-3.5 text-xs text-white placeholder-white/40 focus:outline-none focus:border-pink-400"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-white/80 block mb-1">Mensaje para tus clientas</label>
                    <textarea
                      rows={4}
                      required
                      value={promoForm.message}
                      onChange={e => setPromoForm(p => ({ ...p, message: e.target.value }))}
                      placeholder="Ej. Muestra tu tarjeta Kass Gold VIP en tienda y recibe doble sello o 20% OFF en nueva colección..."
                      className="w-full bg-white/10 border border-white/20 rounded-xl py-2.5 px-3.5 text-xs text-white placeholder-white/40 focus:outline-none focus:border-pink-400 resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-white/80 block mb-1.5">Imagen de la Promoción (Opcional)</label>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold transition-colors">
                        <ImageIcon className="w-4 h-4 text-pink-300" />
                        <span>{promoForm.image_url ? 'Cambiar imagen' : 'Subir imagen'}</span>
                        <input type="file" accept="image/*" onChange={handlePromoImageUpload} className="hidden" />
                      </label>
                      {promoForm.image_url && (
                        <button
                          type="button"
                          onClick={() => setPromoForm(p => ({ ...p, image_url: '' }))}
                          className="text-xs text-rose-300 hover:underline"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={promoSaving}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-pink-500 via-purple-600 to-cyan-500 hover:opacity-95 text-white font-bold text-xs shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{promoSaving ? 'Publicando...' : 'Publicar y Notificar a Clientas'}</span>
                  </button>
                </div>

                {/* Vista previa en vivo de la notificación */}
                <div className="rounded-2xl bg-black/35 border border-white/10 p-4 flex flex-col justify-between space-y-3">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-pink-300">
                    Vista previa en tarjeta del cliente
                  </span>
                  <div className="rounded-2xl bg-gradient-to-br from-zinc-900 to-black border border-amber-400/30 overflow-hidden shadow-xl">
                    {promoForm.image_url && (
                      <img src={promoForm.image_url} alt="Preview promo" className="w-full h-36 object-cover" />
                    )}
                    <div className="p-3.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 text-[10px] font-bold">
                          PROMO VIP
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-white">
                        {promoForm.title || 'Título de tu promoción'}
                      </h4>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        {promoForm.message || 'Aquí aparecerá el mensaje promocional que recibirán tus clientas al instante.'}
                      </p>
                    </div>
                  </div>
                </div>
              </form>
            </div>

            {/* Lista de promociones activas */}
            <div className="glass-panel rounded-3xl p-5 sm:p-6 text-white space-y-4">
              <h3 className="font-bold text-sm flex items-center justify-between">
                <span>Promociones Activas ({promos.length})</span>
              </h3>
              {promos.length === 0 ? (
                <p className="text-xs text-white/50 py-4 text-center">
                  No hay promociones publicadas aún. Crea una arriba para notificar a tus clientas.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {promos.map(promo => (
                    <div key={promo.id} className="rounded-2xl bg-white/5 border border-white/10 overflow-hidden flex flex-col">
                      {promo.image_url && (
                        <img src={promo.image_url} alt={promo.title} className="w-full h-32 object-cover" />
                      )}
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-xs text-amber-300">{promo.title}</h4>
                          <p className="text-[11px] text-white/75 mt-1 line-clamp-3">{promo.message}</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <span className="text-[10px] text-white/40">
                            {promo.created_at ? new Date(promo.created_at).toLocaleDateString() : 'Activa'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeletePromo(promo.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-rose-300 hover:text-rose-200 font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* MODAL CONFIGURAR IDENTIDAD DEL PANEL ADMIN */}
      {showAdminConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="glass-panel rounded-3xl p-6 max-w-sm w-full text-white space-y-4 relative">
            <button
              onClick={() => setShowAdminConfigModal(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-sm"
            >
              ✕
            </button>
            <div className="flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-cyan-300" />
              <h3 className="font-bold text-base">Configuración del Panel</h3>
            </div>
            <form
              onSubmit={async (e) => {
                await handlePublish(e);
                setShowAdminConfigModal(false);
              }}
              className="space-y-3"
            >
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/15">
                {(formData.admin_logo_url || formData.logo_url) ? (
                  <img
                    src={formData.admin_logo_url || formData.logo_url}
                    alt="Logo Panel"
                    className="w-12 h-12 rounded-2xl object-cover border border-white/25 bg-black shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center font-bold text-amber-300 shrink-0">
                    {(formData.name || 'KM').substring(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Cambiar Logo del Panel</span>
                    <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, 'admin_logo_url')} className="hidden" />
                  </label>
                  {formData.admin_logo_url && (
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, admin_logo_url: '' }))}
                      className="block text-[10px] text-rose-300 hover:underline"
                    >
                      Usar logo general de la tienda
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs text-white/70 block mb-1">Nombre en la Cabecera</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-white/10 border border-white/20 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="text-xs text-white/70 block mb-1">Subtítulo del Panel (antes Admin V2 Pro)</label>
                <input
                  type="text"
                  value={formData.admin_title}
                  onChange={(e) => setFormData(prev => ({ ...prev, admin_title: e.target.value }))}
                  placeholder="Ej. Panel Gerencial"
                  className="w-full bg-white/10 border border-white/20 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="p-3 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-white/50 block">
                    Respaldo de Base de Datos
                  </span>
                  <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5 truncate">
                    <Database className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{dbStatus?.label || 'Cargando estado...'}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  disabled={downloadingBackup}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{downloadingBackup ? 'Generando...' : 'Descargar Respaldo JSON'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminConfigModal(false);
                    setShowPinModal(true);
                  }}
                  className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 font-bold text-xs transition-colors"
                >
                  Cambiar PIN
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-bold text-xs shadow-md transition-all"
                >
                  {saving ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL INSTALAR APP ADMIN (PWA iOS y Android) */}
      {showAdminInstallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="glass-panel rounded-3xl p-6 max-w-sm w-full text-white space-y-4 relative">
            <button
              type="button"
              onClick={() => setShowAdminInstallModal(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-sm"
            >
              ✕
            </button>
            <div className="flex items-center gap-3">
              <img
                src="/admin-icon-192.png?v=4"
                alt="Kass Admin"
                className="w-12 h-12 rounded-2xl object-cover border border-amber-400/50 bg-white shadow-lg"
              />
              <div>
                <h3 className="font-bold text-base leading-tight">Instalar Kass Admin</h3>
                <p className="text-[11px] text-white/65">Acceso directo directo a /admin en tu celular</p>
              </div>
            </div>

            {deferredAdminPrompt && (
              <button
                type="button"
                onClick={handleInstallAdminApp}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-bold text-xs shadow-lg flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>Instalar App Admin Ahora</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5 bg-white/10 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setInstallTab('android')}
                className={`py-1.5 rounded-lg transition-colors ${installTab === 'android' ? 'bg-white text-slate-950' : 'text-white/70'}`}
              >
                Android (Chrome)
              </button>
              <button
                type="button"
                onClick={() => setInstallTab('ios')}
                className={`py-1.5 rounded-lg transition-colors ${installTab === 'ios' ? 'bg-white text-slate-950' : 'text-white/70'}`}
              >
                iPhone (Safari)
              </button>
            </div>

            {installTab === 'android' ? (
              <ol className="text-xs text-white/80 space-y-2 list-decimal list-inside bg-white/5 p-3.5 rounded-2xl border border-white/10">
                <li>Abre <strong>/admin</strong> en <strong>Google Chrome</strong>.</li>
                <li>Toca el menú <strong>⋮</strong> (arriba a la derecha).</li>
                <li>Elige <strong>"Instalar aplicación"</strong> o <strong>"Añadir a pantalla de inicio"</strong>.</li>
              </ol>
            ) : (
              <ol className="text-xs text-white/80 space-y-2 list-decimal list-inside bg-white/5 p-3.5 rounded-2xl border border-white/10">
                <li>Abre <strong>/admin</strong> en <strong>Safari</strong> (no dentro de WhatsApp).</li>
                <li>Toca el botón <strong>Compartir</strong> (cuadro con flecha arriba).</li>
                <li>Elige <strong>"Agregar a inicio"</strong> y toca <strong>Agregar</strong>.</li>
              </ol>
            )}
          </div>
        </div>
      )}

      {/* MODAL CENTRO DE NOTIFICACIONES (REFERIDOS PENDIENTES) */}
      {showNotifDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-slate-50 rounded-3xl p-5 sm:p-6 max-w-2xl w-full max-h-[85vh] overflow-y-auto text-slate-900 space-y-4 relative shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-pink-100 text-pink-700 flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base sm:text-lg text-slate-950 leading-tight">
                    Notificaciones de Referidos
                  </h3>
                  <p className="text-xs text-slate-500">
                    Verifica que el invitado pagó su compra antes de activar +{formData.referral_bonus || 2} sellos a ambos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNotifDrawer(false)}
                className="p-2 rounded-xl bg-slate-200/80 hover:bg-slate-300 text-slate-700 transition-colors"
                aria-label="Cerrar notificaciones"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderPendingReferralsContent()}
          </div>
        </div>
      )}

      {/* MODAL CAMBIAR PIN DE SEGURIDAD */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="glass-panel rounded-3xl p-6 max-w-sm w-full text-white space-y-4 relative">
            <button
              onClick={() => setShowPinModal(false)}
              className="absolute top-4 right-4 text-white/50 hover:text-white text-sm"
            >
              ✕
            </button>
            <h3 className="font-bold text-base">Cambiar PIN de Administrador</h3>
            {pinForm.err && <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-200 text-xs">{pinForm.err}</div>}
            {pinForm.msg && <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-200 text-xs">{pinForm.msg}</div>}
            <form onSubmit={handleChangePin} className="space-y-3">
              <div>
                <label className="text-xs text-white/70 block mb-1">PIN Actual</label>
                <input
                  type="password"
                  required
                  value={pinForm.currentPin}
                  onChange={e => setPinForm(p => ({ ...p, currentPin: e.target.value }))}
                  className="w-full bg-white/10 border border-white/20 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-purple-400"
                />
              </div>
              <div>
                <label className="text-xs text-white/70 block mb-1">Nuevo PIN (mínimo 4 caracteres)</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={pinForm.newPin}
                  onChange={e => setPinForm(p => ({ ...p, newPin: e.target.value }))}
                  className="w-full bg-white/10 border border-white/20 rounded-xl py-2 px-3 text-xs text-white focus:outline-none focus:border-purple-400"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs transition-colors"
              >
                Guardar Nuevo PIN
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BOTÓN FLOTANTE FIJO "+ Marcar sello" (Siempre visible en cualquier scroll o pantalla) */}
      {activeMenu !== 'scanner' && (
        <motion.button
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setActiveMenu('scanner')}
          className="fixed bottom-20 md:bottom-6 right-5 z-40 px-5 py-3.5 rounded-full bg-gradient-to-r from-cyan-500 via-purple-600 to-pink-500 text-white font-extrabold text-xs shadow-2xl shadow-purple-950/60 border border-white/25 flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Marcar sello</span>
        </motion.button>
      )}

      {/* BARRA INFERIOR FLOTANTE PARA MÓVILES (Adaptabilidad móvil total) */}
      <nav className="md:hidden fixed bottom-2 left-2 right-2 z-30 glass-panel rounded-full px-2 py-1.5 flex items-center justify-around">
        {[
          { id: 'home', label: 'Métricas', icon: BarChart3 },
          { id: 'customers', label: 'Clientes', icon: Users },
          { id: 'mypage', label: 'Mi página', icon: FileText },
          { id: 'promos', label: 'Promos', icon: Megaphone },
          { id: 'poster', label: 'QR', icon: QrCode },
          { id: 'scanner', label: 'Caja', icon: Plus }
        ].map(item => {
          const Icon = item.icon;
          const isActive = activeMenu === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveMenu(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-full text-[10px] font-bold transition-all ${
                isActive ? 'bg-white text-slate-950 shadow-sm' : 'text-white/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
