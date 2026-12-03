import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Users, Search, Plus, Download, Gift, Award, Eye, 
  Sparkles, CheckCircle2, ChevronRight, Phone, Calendar,
  MessageCircle, ArrowUpRight, Filter, Star, Clock, LayoutGrid, List,
  Trash2, Pencil, Lock
} from 'lucide-react';

export default function CustomerManagement({ 
  settings, 
  onOpenCashierWithCustomer,
  initialFilter = 'all',
  externalSearch = ''
}) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState(externalSearch || '');
  const [filter, setFilter] = useState(initialFilter); // 'all', 'ready', 'at_risk', 'dormant', 'loyal', 'regular', 'new', 'referred'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' (Admin Dashboard V2) | 'table'
  const [loading, setLoading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedCustomerDetails, setSelectedCustomerDetails] = useState(null);
  const [securityModal, setSecurityModal] = useState(null); // { mode: 'edit' | 'delete', customer }
  const [editForm, setEditForm] = useState({ name: '', phone: '', current_stamps: 0 });
  const [adminPinInput, setAdminPinInput] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [securityLoading, setSecurityLoading] = useState(false);

  const openSecurityAction = (mode, cust) => {
    setEditForm({
      name: cust.name || '',
      phone: cust.phone || '',
      current_stamps: cust.current_stamps || 0
    });
    setAdminPinInput('');
    setSecurityError('');
    setSecurityModal({ mode, customer: cust });
  };

  const handleConfirmSecurityAction = async (e) => {
    e.preventDefault();
    if (!securityModal?.customer || !adminPinInput.trim()) {
      setSecurityError('Ingresa tu código de ingreso (PIN).');
      return;
    }
    setSecurityLoading(true);
    setSecurityError('');
    const targetCust = securityModal.customer;
    try {
      const isDelete = securityModal.mode === 'delete';
      const res = await fetch(`/api/customers/${targetCust.id}`, {
        method: isDelete ? 'DELETE' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(
          isDelete
            ? { pin: adminPinInput.trim() }
            : { ...editForm, pin: adminPinInput.trim() }
        )
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo completar la acción');

      setSecurityModal(null);
      if (isDelete) {
        setSelectedCustomerDetails(null);
      } else if (data.customer) {
        setSelectedCustomerDetails(prev => prev ? { ...prev, ...data.customer } : null);
      }
      fetchCustomers();
    } catch (err) {
      setSecurityError(err.message);
    } finally {
      setSecurityLoading(false);
    }
  };

  // Sincronizar initialFilter y externalSearch si cambian desde el padre
  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (externalSearch !== undefined) setSearch(externalSearch);
  }, [externalSearch]);

  // New customer form state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newReferralCode, setNewReferralCode] = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState('');

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/customers?q=${encodeURIComponent(search)}`, {
        credentials: 'include'
      });
      const data = await res.json();
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [search]);

  // Cargar detalles de un cliente
  const handleOpenDetails = async (cust) => {
    try {
      const res = await fetch(`/api/customers/${cust.id}`);
      const data = await res.json();
      setSelectedCustomerDetails(data);
    } catch (e) {
      setSelectedCustomerDetails(cust);
    }
  };

  // Filtrado inteligente por ritmo de visitas y estado
  const target = settings?.stamps_target || 10;
  const filteredCustomers = customers.filter(c => {
    if (filter === 'ready') return c.current_stamps >= target;
    if (filter === 'at_risk') return c.segment?.key === 'at_risk';
    if (filter === 'dormant') return c.segment?.key === 'dormant';
    if (filter === 'loyal') return c.segment?.key === 'loyal';
    if (filter === 'regular') return c.segment?.key === 'regular';
    if (filter === 'new') return c.segment?.key === 'new';
    if (filter === 'referred') return Boolean(c.referred_by_code);
    return true;
  });

  // Métricas rápidas por ritmo
  const readyCount = customers.filter(c => c.current_stamps >= target).length;
  const atRiskCount = customers.filter(c => c.segment?.key === 'at_risk').length;
  const dormantCount = customers.filter(c => c.segment?.key === 'dormant').length;
  const loyalCount = customers.filter(c => c.segment?.key === 'loyal').length;
  const regularCount = customers.filter(c => c.segment?.key === 'regular').length;
  const newCount = customers.filter(c => c.segment?.key === 'new').length;
  const referredCount = customers.filter(c => Boolean(c.referred_by_code)).length;

  // Registrar cliente manual
  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) {
      setAddError('Nombre y teléfono son obligatorios.');
      return;
    }

    setAddLoading(true);
    setAddError('');

    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          phone: newPhone.trim(),
          email: newEmail.trim() || undefined,
          referred_by_code: newReferralCode.trim() ? newReferralCode.trim().toUpperCase() : undefined
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al crear cliente');

      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      setNewReferralCode('');
      fetchCustomers();
      if (onOpenCashierWithCustomer) {
        onOpenCashierWithCustomer(data);
      }
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAddLoading(false);
    }
  };

  // Exportar a CSV
  const exportToCSV = () => {
    if (customers.length === 0) return;
    const headers = ['Código', 'Nombre', 'Teléfono', 'Email', 'Sellos Actuales', 'Total Sellos', 'Tarjetas Completadas', 'Referido Por', 'Fecha Registro'];
    const rows = customers.map(c => [
      c.customer_code,
      `"${c.name.replace(/"/g, '""')}"`,
      c.phone,
      c.email || '',
      c.current_stamps,
      c.total_stamps_earned,
      c.cards_completed,
      c.referred_by_code || '',
      c.created_at
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `clientes_kass_moda_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openWhatsApp = (phone, name) => {
    const clean = phone.replace(/[^0-9]/g, '');
    const msg = encodeURIComponent(`¡Hola ${name}! Te escribimos de Kass moda y estilo ✨ Tienes sellos acumulados en tu tarjeta de fidelización.`);
    window.open(`https://wa.me/${clean}?text=${msg}`, '_blank');
  };

  // Acción Rápida de Rescate por WhatsApp (Reactivación de clientas atrasadas o dormidas)
  const sendReactivationWhatsApp = (cust) => {
    const clean = (cust.phone || '').replace(/[^0-9]/g, '');
    const msg = encodeURIComponent(
      `¡Hola ${cust.name}! Te extrañamos en Kass moda y estilo ✨ Hace unos días no nos visitas. Tenemos prendas nuevas que te encantarán. Pasa esta semana y obtén un sello extra en tu tarjeta de fidelización 👗`
    );
    window.open(`https://wa.me/${clean}?text=${msg}`, '_blank');
  };

  return (
    <div className="space-y-6 font-sans text-white">
      {/* 1. Header con métricas Glassy V2 animadas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <motion.div
          whileHover={{ y: -5, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setFilter('all')}
          className="glass-card p-5 rounded-2xl flex items-center gap-4 cursor-pointer"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400/25 to-blue-500/20 border border-white/20 text-cyan-300 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider block">Total Clientes</span>
            <span className="text-2xl font-black text-white">{customers.length}</span>
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -5, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setFilter('ready')}
          className="glass-card p-5 rounded-2xl flex items-center gap-4 cursor-pointer"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400/30 to-orange-500/20 border border-white/20 text-amber-300 flex items-center justify-center">
            <Gift className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-white/60 uppercase tracking-wider block">Premios Listos</span>
            <span className="text-2xl font-black text-amber-300">{readyCount} 🔥</span>
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -5, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setFilter('at_risk')}
          className="glass-card p-5 rounded-2xl flex items-center gap-4 cursor-pointer border-amber-400/30"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/25 to-yellow-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-amber-300/80 uppercase tracking-wider block">Atrasadas</span>
            <span className="text-2xl font-black text-amber-300">{atRiskCount}</span>
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -5, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setFilter('dormant')}
          className="glass-card p-5 rounded-2xl flex items-center gap-4 cursor-pointer border-rose-400/30"
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500/25 to-pink-500/15 border border-rose-400/30 text-rose-300 flex items-center justify-center">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-rose-300/80 uppercase tracking-wider block">Dormidas</span>
            <span className="text-2xl font-black text-rose-300">{dormantCount}</span>
          </div>
        </motion.div>
      </div>

      {/* 2. Contenedor Glassy Principal */}
      <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search Input Glassy */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-white/40 absolute left-4 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por Nombre, Teléfono o Código (ej. 1937)..."
              className="w-full bg-white/10 border border-white/15 rounded-full py-2.5 pl-10 pr-4 text-xs text-white placeholder-white/40 focus:outline-none focus:border-cyan-400/60 focus:bg-white/15 transition-all font-medium"
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Toggle Tarjetas / Tabla */}
            <div className="flex items-center bg-white/10 p-1 rounded-full border border-white/15">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1 transition-all ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-white/60 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Tarjetas</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1 transition-all ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-white/60 hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Lista</span>
              </button>
            </div>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={exportToCSV}
              className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar</span>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setShowAddModal(true)}
              className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-900/30 flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo Cliente</span>
            </motion.button>
          </div>
        </div>

        {/* Filter Pills animados */}
        <div className="flex gap-2 overflow-x-auto pb-1 pt-1 scrollbar-none">
          {[
            { id: 'all', label: `Todos (${customers.length})` },
            { id: 'at_risk', label: `⚠️ Atrasadas (${atRiskCount})` },
            { id: 'dormant', label: `💤 Dormidas (${dormantCount})` },
            { id: 'ready', label: `🎁 Premio Listo (${readyCount})` },
            { id: 'loyal', label: `⭐ Fieles (${loyalCount})` },
            { id: 'regular', label: `💜 Regulares (${regularCount})` },
            { id: 'new', label: `✨ Nuevas (${newCount})` },
            { id: 'referred', label: `👥 Referidos (${referredCount})` }
          ].map(p => {
            const active = filter === p.id;
            return (
              <motion.button
                key={p.id}
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setFilter(p.id)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                  active
                    ? 'bg-white text-slate-900 border-white shadow-md'
                    : 'bg-white/5 text-white/70 border-white/15 hover:bg-white/15 hover:text-white'
                }`}
              >
                {p.label}
              </motion.button>
            );
          })}
        </div>

        {/* 3A. VISTA TARJETAS GLASSY V2 (4 Columnas dinámicas estilo Admin Dashboard V2) */}
        {viewMode === 'cards' ? (
          <AnimatePresence mode="popLayout">
            {filteredCustomers.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredCustomers.map((c, idx) => {
                  const isReady = c.current_stamps >= target;
                  const isAtRiskOrDormant = c.segment?.key === 'at_risk' || c.segment?.key === 'dormant';
                  const pct = Math.min(100, Math.round((c.current_stamps / target) * 100));

                  const headerGrad = isReady
                    ? 'from-amber-500/40 via-orange-500/25 to-transparent'
                    : c.segment?.key === 'loyal'
                    ? 'from-emerald-500/35 via-teal-500/20 to-transparent'
                    : c.segment?.key === 'at_risk'
                    ? 'from-amber-500/30 via-yellow-500/15 to-transparent'
                    : c.segment?.key === 'dormant'
                    ? 'from-rose-500/35 via-pink-500/20 to-transparent'
                    : 'from-cyan-500/30 via-purple-500/20 to-transparent';

                  return (
                    <motion.div
                      key={c.id}
                      layout
                      initial={{ opacity: 0, y: 14, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.25) }}
                      whileHover={{ y: -6, scale: 1.015 }}
                      className="glass-card rounded-3xl overflow-hidden flex flex-col justify-between group"
                    >
                      {/* Top Visual Header */}
                      <div className={`p-4 bg-gradient-to-br ${headerGrad} border-b border-white/10 space-y-3`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-black/40 text-white border border-white/15 backdrop-blur-md">
                            {c.segment?.label || 'Cliente'}
                          </span>
                          <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded-full bg-white/15 text-amber-300 border border-white/20">
                            {c.current_stamps}/{target} sellos
                          </span>
                        </div>

                        {/* Mini Barra de Sellos */}
                        <div className="space-y-1">
                          <div className="w-full h-1.5 rounded-full bg-black/30 overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.5, ease: 'easeOut' }}
                              className={`h-full rounded-full ${
                                isReady ? 'bg-amber-400' : 'bg-gradient-to-r from-cyan-400 to-purple-400'
                              }`}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Cuerpo: Identidad y Código */}
                      <div className="p-4 space-y-3 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-cyan-400 to-purple-500 text-white flex items-center justify-center font-black text-xs shrink-0 shadow-md">
                              {c.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-sm text-white truncate">{c.name}</h4>
                              <span className="text-[11px] text-white/50 block truncate">{c.phone}</span>
                            </div>
                          </div>
                          <span className="font-mono text-xs font-black px-2 py-1 rounded-xl bg-black/40 text-amber-300 border border-amber-400/30 shrink-0">
                            {c.customer_code}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-white/50 pt-1">
                          <span>
                            {c.segment?.daysSinceLastVisit !== undefined
                              ? `Última visita: hace ${c.segment.daysSinceLastVisit}d`
                              : `${c.total_stamps_earned} sellos totales`}
                          </span>
                          {c.referred_by_code && (
                            <span className="inline-flex items-center gap-1 font-bold">
                              <span className="text-pink-300">👥 Ref: {c.referred_by_code}</span>
                              {Number(c.referral_bonus_applied || 0) === 1 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] border border-emerald-400/30">
                                  Activado
                                </span>
                              ) : Number(c.referral_bonus_applied || 0) === -1 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-white/50 text-[9px] border border-white/15">
                                  Descartado
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[9px] border border-amber-400/35">
                                  Pendiente pago
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Footer Acciones Pill */}
                      <div className="px-4 pb-4 pt-1 flex items-center gap-1.5">
                        <motion.button
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => sendReactivationWhatsApp(c)}
                          className={`flex-1 py-2 px-2.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                            isAtRiskOrDormant
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-900/30'
                              : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                          }`}
                          title="Enviar mensaje de reactivación por WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{isAtRiskOrDormant ? 'Rescatar' : 'WhatsApp'}</span>
                        </motion.button>

                        <motion.button
                          whileHover={{ scale: 1.04 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => onOpenCashierWithCustomer && onOpenCashierWithCustomer(c)}
                          className="flex-1 py-2 px-2.5 rounded-full bg-white text-slate-950 hover:bg-amber-300 font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-md transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Sello</span>
                        </motion.button>

                        <motion.button
                          whileHover={{ scale: 1.08 }}
                          whileTap={{ scale: 0.92 }}
                          onClick={() => handleOpenDetails(c)}
                          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white border border-white/15 transition-colors"
                          title="Ver Historial y Detalles"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </motion.button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center text-white/50 text-xs">
                No se encontraron clientes con esos filtros.
              </div>
            )}
          </AnimatePresence>
        ) : (
          /* 3B. VISTA TABLA COMPACTA GLASSY */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase font-extrabold text-white/40 tracking-wider">
                  <th className="py-3 px-3">Cliente</th>
                  <th className="py-3 px-3">Código</th>
                  <th className="py-3 px-3">Progreso de Sellos</th>
                  <th className="py-3 px-3">Ritmo de Visita / Estado</th>
                  <th className="py-3 px-3 text-right">Acciones Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-xs font-medium">
                {filteredCustomers.length > 0 ? (
                  filteredCustomers.map(c => {
                    const isReady = c.current_stamps >= target;
                    const isAtRiskOrDormant = c.segment?.key === 'at_risk' || c.segment?.key === 'dormant';
                    return (
                      <tr key={c.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-cyan-400 to-purple-500 text-white flex items-center justify-center font-bold text-xs shadow-sm">
                              {c.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <span className="font-bold text-white text-sm block leading-tight">{c.name}</span>
                              <span className="text-white/50 text-[11px]">{c.phone}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-mono text-xs font-black px-2.5 py-1 rounded-xl bg-black/40 text-amber-300 border border-white/15">
                            {c.customer_code}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="space-y-1 max-w-[140px]">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-white">{c.current_stamps} de {target}</span>
                              <span className="text-white/50 text-[10px]">{Math.round((c.current_stamps / target) * 100)}%</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${isReady ? 'bg-amber-400' : 'bg-cyan-400'}`}
                                style={{ width: `${Math.min(100, (c.current_stamps / target) * 100)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-white border border-white/15">
                            {c.segment?.label || 'Cliente'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => sendReactivationWhatsApp(c)}
                              className={`px-2.5 py-1.5 rounded-full font-bold text-xs flex items-center gap-1 ${
                                isAtRiskOrDormant ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-white'
                              }`}
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{isAtRiskOrDormant ? 'Rescatar' : 'WA'}</span>
                            </button>
                            <button
                              onClick={() => onOpenCashierWithCustomer && onOpenCashierWithCustomer(c)}
                              className="px-3 py-1.5 rounded-full bg-white text-slate-950 font-bold text-xs flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Sello</span>
                            </button>
                            <button
                              onClick={() => handleOpenDetails(c)}
                              className="p-2 rounded-full bg-white/10 text-white"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-white/50">
                      No se encontraron clientes con esos filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: DETALLES E HISTORIAL DEL CLIENTE */}
      {selectedCustomerDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-200 space-y-5 relative">
            <button
              onClick={() => setSelectedCustomerDetails(null)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-900 flex items-center justify-center"
            >
              ✕
            </button>

            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-purple-500 to-pink-500 text-white flex items-center justify-center font-bold text-xl shadow-md">
                {selectedCustomerDetails.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="font-bold text-lg text-slate-900">{selectedCustomerDetails.name}</h3>
                <p className="text-xs text-slate-500">{selectedCustomerDetails.phone}</p>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-purple-700 inline-block mt-1">
                  Código: {selectedCustomerDetails.customer_code}
                </span>
              </div>
            </div>

            {/* Resumen */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Sellos Activos</span>
                <span className="text-base font-black text-purple-600">{selectedCustomerDetails.current_stamps}/10</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Históricos</span>
                <span className="text-base font-black text-slate-900">{selectedCustomerDetails.total_stamps_earned}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Completadas</span>
                <span className="text-base font-black text-amber-500">{selectedCustomerDetails.cards_completed || 0} 🏆</span>
              </div>
            </div>

            {/* Historial de transacciones */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Historial de Compras & Sellos:</span>
              </h4>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {selectedCustomerDetails.history && selectedCustomerDetails.history.length > 0 ? (
                  selectedCustomerDetails.history.map((h, i) => (
                    <div key={i} className="flex items-center justify-between p-2 rounded-xl bg-slate-50 text-xs">
                      <div>
                        <div className="font-bold text-slate-800">{h.note || 'Compra registrada'}</div>
                        <div className="text-[10px] text-slate-400">{new Date(h.created_at).toLocaleDateString()}</div>
                      </div>
                      <span className={`font-mono font-bold px-2 py-0.5 rounded text-xs ${
                        h.stamps_added > 0 ? 'bg-purple-100 text-purple-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {h.stamps_added > 0 ? `+${h.stamps_added}` : h.stamps_added} sellos
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 py-3 text-center">No hay compras registradas aún.</p>
                )}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                onClick={() => sendReactivationWhatsApp(selectedCustomerDetails)}
                className="w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 transition-all active:scale-95"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Enviar mensaje de reactivación por WhatsApp</span>
              </button>

              <button
                onClick={() => {
                  setSelectedCustomerDetails(null);
                  if (onOpenCashierWithCustomer) {
                    onOpenCashierWithCustomer(selectedCustomerDetails);
                  }
                }}
                className="w-full py-2.5 rounded-2xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-bold text-xs shadow-md transition-all active:scale-95"
              >
                Marcar Sello para este Cliente
              </button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openSecurityAction('edit', selectedCustomerDetails)}
                  className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar datos</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSecurityAction('delete', selectedCustomerDetails)}
                  className="py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar cliente</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SEGURIDAD CON CÓDIGO DE INGRESO (EDITAR / ELIMINAR CLIENTE) */}
      {securityModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 space-y-4 relative">
            <button
              type="button"
              onClick={() => setSecurityModal(null)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-900 flex items-center justify-center"
            >
              ✕
            </button>

            <div className="flex items-center gap-2.5">
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                securityModal.mode === 'delete' ? 'bg-rose-100 text-rose-600' : 'bg-purple-100 text-purple-700'
              }`}>
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {securityModal.mode === 'delete' ? 'Eliminar Cliente' : 'Editar Cliente'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {securityModal.customer.name} · Cód: {securityModal.customer.customer_code}
                </p>
              </div>
            </div>

            {securityError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-semibold">
                {securityError}
              </div>
            )}

            <form onSubmit={handleConfirmSecurityAction} className="space-y-3">
              {securityModal.mode === 'edit' ? (
                <>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">Nombre Completo</label>
                    <input
                      type="text"
                      required
                      value={editForm.name}
                      onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Teléfono</label>
                      <input
                        type="tel"
                        required
                        value={editForm.phone}
                        onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Sellos actuales</label>
                      <input
                        type="number"
                        min={0}
                        value={editForm.current_stamps}
                        onChange={e => setEditForm(f => ({ ...f, current_stamps: Number(e.target.value) }))}
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 font-mono focus:outline-none focus:border-purple-600"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
                  Esta acción eliminará permanentemente al cliente y todo su historial de sellos.
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Código de ingreso (PIN de Administrador) *
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={adminPinInput}
                  onChange={e => setAdminPinInput(e.target.value)}
                  placeholder="Ingresa tu PIN para confirmar"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSecurityModal(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={securityLoading}
                  className={`flex-1 py-2.5 rounded-xl text-white text-xs font-bold shadow-md disabled:opacity-50 ${
                    securityModal.mode === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#7c3aed] hover:bg-[#6d28d9]'
                  }`}
                >
                  {securityLoading
                    ? 'Procesando...'
                    : securityModal.mode === 'delete'
                      ? 'Confirmar Eliminación'
                      : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: AGREGAR CLIENTE MANUAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-sm w-full shadow-2xl border border-slate-200 space-y-4 relative">
            <button
              onClick={() => setShowAddModal(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-900 flex items-center justify-center"
            >
              ✕
            </button>

            <h3 className="font-bold text-lg text-slate-900">Registrar Cliente en Mostrador</h3>

            {addError && (
              <div className="p-2.5 rounded-xl bg-red-50 text-red-600 text-xs">
                {addError}
              </div>
            )}

            <form onSubmit={handleCreateCustomer} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Nombre Completo *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Carolina Martínez"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Teléfono / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Ej. 300 123 4567"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Código de Referido (Opcional)</label>
                <input
                  type="text"
                  maxLength={4}
                  value={newReferralCode}
                  onChange={(e) => setNewReferralCode(e.target.value)}
                  placeholder="Ej. 1937"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 font-mono focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={addLoading}
                  className="flex-1 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-xs font-bold shadow-md disabled:opacity-50"
                >
                  {addLoading ? 'Guardando...' : 'Crear Tarjeta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
