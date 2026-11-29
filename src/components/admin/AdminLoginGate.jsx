import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, ShieldCheck, ArrowRight, AlertCircle, Sparkles } from 'lucide-react';

export default function AdminLoginGate({ settings, onLoginSuccess }) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!pin.trim()) {
      setError('Ingresa tu PIN de administrador.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ pin: pin.trim() })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'PIN incorrecto');
      }

      onLoginSuccess();
    } catch (err) {
      setError(err.message);
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0c0d14] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-purple-950/50 via-[#0d0e16] to-[#08090d] flex items-center justify-center p-4 font-sans">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md glass-card rounded-3xl p-8 space-y-6 text-white relative overflow-hidden"
      >
        <div className="absolute -right-16 -top-16 w-44 h-44 rounded-full bg-purple-600/20 blur-3xl pointer-events-none" />

        <div className="text-center space-y-2 relative z-10">
          {settings?.logo_url ? (
            <img
              src={settings.logo_url}
              alt={settings?.name || 'Logo'}
              className="w-16 h-16 rounded-2xl object-cover mx-auto shadow-lg border border-white/25 bg-black"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500/30 to-amber-500/20 border border-white/20 flex items-center justify-center mx-auto shadow-lg">
              <ShieldCheck className="w-8 h-8 text-amber-300" />
            </div>
          )}
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300 inline-flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            <span>Acceso Privado</span>
          </span>
          <h1 className="font-serif text-2xl font-bold text-white">
            {settings?.name || 'Kass moda y estilo'}
          </h1>
          <p className="text-xs text-white/60">
            Panel Administrativo y Caja. Ingresa tu PIN de seguridad para continuar.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 relative z-10">
          <div>
            <label className="block text-xs font-bold text-white/70 mb-2">
              PIN / Contraseña de Administrador
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-white/40 absolute left-4 top-3.5" />
              <input
                type="password"
                autoFocus
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="w-full bg-white/10 border border-white/20 focus:border-purple-400 rounded-2xl py-3 pl-11 pr-4 text-white placeholder-white/30 text-center font-mono text-lg tracking-widest focus:outline-none transition-all"
              />
            </div>
          </div>

          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#7c3aed] to-[#a855f7] hover:from-[#6d28d9] hover:to-[#9333ea] text-white font-bold text-xs shadow-lg shadow-purple-900/40 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <span>{loading ? 'Verificando sesión segura...' : 'Desbloquear Panel'}</span>
            <ArrowRight className="w-4 h-4" />
          </motion.button>
        </form>

        <p className="text-[10px] text-center text-white/40 pt-2">
          Sesión protegida con cookie cifrada HttpOnly y bloqueo anti fuerza bruta.
        </p>
      </motion.div>
    </div>
  );
}
