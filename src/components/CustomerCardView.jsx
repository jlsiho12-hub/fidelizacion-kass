import React, { useState, useEffect } from 'react';
import { 
  Share2, QrCode, Copy, Check, MessageCircle,
  MapPin, Phone, Users, Sparkles, Gift, ChevronDown, ChevronUp,
  RotateCcw, History, Award, Smartphone, Star, Bell, X, LogOut, Wallet
} from 'lucide-react';
import LoyaltyCard from './LoyaltyCard';
import WalletPassModal from './WalletPassModal';
import SocialLinksBar from './SocialLinksBar';
import { generateQrDataUrl } from '../utils/themeUtils';

export default function CustomerCardView({ 
  customer, 
  settings, 
  onRefreshCustomer,
  onSwitchCustomer 
}) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [customerQrUrl, setCustomerQrUrl] = useState('');
  const [googleWalletUrl, setGoogleWalletUrl] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [openAccordion, setOpenAccordion] = useState(null); // 'how', 'conditions'
  const [promotions, setPromotions] = useState([]);
  const [activeToastPromo, setActiveToastPromo] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const origin = window.location.origin;
  const referralLink = `${origin}/?ref=${customer?.customer_code || ''}`;

  useEffect(() => {
    fetch('/api/promotions')
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        const list = Array.isArray(data) ? data : [];
        setPromotions(list);
        if (list.length > 0) {
          const newest = list[0];
          const lastSeen = localStorage.getItem('kass_last_seen_promo_id');
          if (String(newest.id) !== String(lastSeen)) {
            setActiveToastPromo(newest);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(newest.title, {
                  body: newest.message,
                  icon: newest.image_url || '/kass-app-icon.jpg'
                });
              } catch (_) {}
            }
          }
        }
      })
      .catch(console.error);
  }, []);

  const dismissToastPromo = () => {
    if (activeToastPromo) {
      localStorage.setItem('kass_last_seen_promo_id', String(activeToastPromo.id));
    }
    setActiveToastPromo(null);
  };

  const requestPromoNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted' && promotions.length > 0) {
        new Notification(promotions[0].title, {
          body: promotions[0].message,
          icon: promotions[0].image_url || '/kass-app-icon.jpg'
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (customer?.customer_code) {
      generateQrDataUrl(customer.customer_code, { width: 300 }).then(url => {
        setCustomerQrUrl(url || '');
      });
    }
  }, [customer]);

  useEffect(() => {
    if (!customer?.customer_code) return;
    fetch(`/api/customers/${encodeURIComponent(customer.customer_code)}/google-wallet`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.configured && data?.saveUrl) {
          setGoogleWalletUrl(data.saveUrl);
        }
      })
      .catch(() => {});
  }, [customer?.customer_code]);

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    if (type === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } else {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    }
  };

  const shareViaWhatsApp = () => {
    const text = encodeURIComponent(
      `¡Hola! Te invito a disfrutar de lo mejor en moda con ${settings?.name || 'Kass moda y estilo'} ✨🛍️\n\n` +
      `Al pagar tu primera compra, solo di mi código de invitación: *${customer?.customer_code}* o regístrate aquí:\n` +
      `${referralLink}\n\n` +
      `¡Ambos ganamos 2 sellos de regalo para reclamar premios y descuentos! 🎁👗`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const defaultBanner = "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?q=80&w=1000&auto=format&fit=crop";

  return (
    <div className="max-w-md mx-auto min-h-screen bg-[#f8f9fa] text-slate-900 pb-20 shadow-xl overflow-hidden font-sans relative">
      {/* NOTIFICACIÓN FLOTANTE DE NUEVA PROMOCIÓN */}
      {activeToastPromo && (
        <div className="fixed top-3 left-3 right-3 max-w-md mx-auto z-50 animate-in slide-in-from-top duration-300">
          <div className="bg-zinc-950 text-white rounded-2xl p-3.5 shadow-2xl border border-amber-400/40 flex items-start gap-3">
            {activeToastPromo.image_url ? (
              <img
                src={activeToastPromo.image_url}
                alt={activeToastPromo.title}
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/15"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 block">
                Nueva Promoción VIP
              </span>
              <h4 className="font-bold text-xs text-white truncate">{activeToastPromo.title}</h4>
              <p className="text-[11px] text-zinc-300 line-clamp-2 mt-0.5">{activeToastPromo.message}</p>
            </div>
            <button
              type="button"
              onClick={dismissToastPromo}
              className="text-zinc-400 hover:text-white p-1 shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {/* 1. BANNER DE PORTADA (Estilo Imagen 1) */}
      <div className="relative h-44 sm:h-48 w-full bg-slate-900 overflow-hidden">
        <img 
          src={settings?.banner_url || defaultBanner} 
          alt="Portada Kass Moda" 
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/60" />

        {/* Botón discreto para cerrar sesión del cliente */}
        <button
          onClick={onSwitchCustomer}
          className="absolute top-3 right-3 text-[11px] font-semibold bg-black/55 hover:bg-black/75 text-white/95 backdrop-blur-md px-3 py-1 rounded-full transition-all flex items-center gap-1.5"
        >
          <LogOut className="w-3 h-3" />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {/* 2. LOGO FLOTANTE & NOMBRE DEL NEGOCIO (Estilo Imagen 1: "NOIR / Café Aurora") */}
      <div className="px-5 relative -mt-12 pb-4">
        <div className="flex items-end justify-between mb-3">
          {/* Logo Circular/Squircle */}
          <img 
            src={settings?.logo_url || '/kass-app-icon.jpg'} 
            alt={settings?.name || 'Logo'} 
            className="w-20 h-20 rounded-3xl object-cover border-4 border-[#f8f9fa] shadow-xl bg-black"
          />

          {/* Quick wallet/save button */}
          <button
            onClick={() => setShowWalletModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:text-pink-600 text-xs font-bold shadow-sm transition-all"
          >
            <Smartphone className="w-3.5 h-3.5 text-pink-600" />
            <span>Guardar en Celular</span>
          </button>
        </div>

        {/* Nombre y descripción */}
        <h1 className="font-bold text-2xl text-slate-900 tracking-tight leading-tight">
          {settings?.name || 'Kass moda y estilo'}
        </h1>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          {settings?.slogan || 'Moda de especialidad y tendencia. Ambiente acogedor y lo mejor en prendas y accesorios.'}
        </p>
        <SocialLinksBar settings={settings} />
      </div>

      {/* 3. TARJETA: PROGRAMA DE FIDELIZACIÓN (Estilo Imagen 1: "Lleva un Café Gratis") */}
      <div className="px-5 mb-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-amber-500 to-yellow-300 flex items-center justify-center text-stone-950 shadow-md shrink-0">
            <Star className="w-6 h-6 fill-stone-950 text-stone-950" />
          </div>
          <div className="flex-1">
            <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-400 block">
              PROGRAMA DE FIDELIZACIÓN
            </span>
            <h3 className="font-bold text-sm text-slate-900 leading-tight">
              {settings?.program_name || 'Lleva un Premio Gratis'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {settings?.how_it_works || `Junta ${settings?.stamps_target || 10} sellos y gánate un regalo exclusivo`}
            </p>
          </div>
        </div>
      </div>

      {/* 3.5. PROMOCIONES VIGENTES Y AVISOS */}
      {promotions.length > 0 && (
        <div className="px-5 mb-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-pink-600 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Promoción Vigente</span>
            </span>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={requestPromoNotifications}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-pink-600 bg-white border border-slate-200 px-2.5 py-1 rounded-full shadow-sm"
              >
                <Bell className="w-3 h-3 text-pink-500" />
                <span>Activar avisos</span>
              </button>
            )}
          </div>
          {promotions.slice(0, 2).map((promo) => (
            <div
              key={promo.id}
              className="rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-black text-white border border-amber-400/30 overflow-hidden shadow-md"
            >
              {promo.image_url && (
                <img src={promo.image_url} alt={promo.title} className="w-full h-36 object-cover" />
              )}
              <div className="p-3.5 space-y-1">
                <h4 className="font-bold text-sm text-amber-300 leading-snug">{promo.title}</h4>
                <p className="text-xs text-zinc-200 leading-relaxed">{promo.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. TARJETA DIGITAL DE SELLOS KASS GOLD VIP */}
      <div className="px-5 mb-5">
        <LoyaltyCard 
          settings={settings} 
          customer={customer}
          qrUrl={customerQrUrl}
        />
      </div>

      {/* 4.5. BOTÓN VISUAL OFICIAL: AÑADIR A GOOGLE WALLET */}
      {googleWalletUrl && (
        <div className="px-5 mb-5 flex justify-center">
          <a
            href={googleWalletUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 px-5 rounded-full bg-[#1f1f1f] hover:bg-black border border-zinc-700 text-white shadow-lg flex items-center justify-center gap-3 transition-all active:scale-95"
          >
            {/* Ícono oficial multicolor estilo Google Wallet */}
            <svg width="26" height="22" viewBox="0 0 26 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="shrink-0">
              <rect x="2" y="2" width="22" height="14" rx="3" fill="#4285F4" />
              <rect x="2" y="4.5" width="22" height="12.5" rx="3" fill="#34A853" />
              <rect x="2" y="7" width="22" height="11" rx="3" fill="#FBBC05" />
              <path d="M2 10C2 8.89543 2.89543 8 4 8H9.5C10.3284 8 11.0522 8.54415 11.4257 9.2869C11.7977 10.0265 12.2023 10.0265 12.5743 9.2869C12.9478 8.54415 13.6716 8 14.5 8H22C23.1046 8 24 8.89543 24 10V18C24 19.6569 22.6569 21 21 21H5C3.34315 21 2 19.6569 2 18V10Z" fill="#EA4335" />
              <path d="M2 11.5C2 10.3954 2.89543 9.5 4 9.5H8.8C9.75 9.5 10.45 10.1 10.95 10.9C11.45 11.7 12.55 11.7 13.05 10.9C13.55 10.1 14.25 9.5 15.2 9.5H22C23.1046 9.5 24 10.3954 24 11.5V18C24 19.6569 22.6569 21 21 21H5C3.34315 21 2 19.6569 2 18V11.5Z" fill="#1F1F1F" stroke="#5F6368" strokeWidth="0.7" />
              <path d="M2 11.5C2 10.3954 2.89543 9.5 4 9.5H8.8C9.75 9.5 10.45 10.1 10.95 10.9C11.45 11.7 12.55 11.7 13.05 10.9C13.55 10.1 14.25 9.5 15.2 9.5H22C23.1046 9.5 24 10.3954 24 11.5V18C24 19.6569 22.6569 21 21 21H5C3.34315 21 2 19.6569 2 18V11.5Z" fill="#FFFFFF" fillOpacity="0.06" />
            </svg>
            <div className="text-left leading-tight">
              <span className="block text-[10px] text-zinc-300 font-medium">Añadir a</span>
              <span className="block text-sm font-extrabold tracking-tight text-white">Google Wallet</span>
            </div>
          </a>
        </div>
      )}

      {/* 5. CÓDIGO QR: "MUÉSTRALO EN CAJA" (Estilo Imagen 3) */}
      <div className="px-5 mb-5 text-center">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm inline-block w-full">
          {customerQrUrl ? (
            <img src={customerQrUrl} alt="QR Cliente" className="w-48 h-48 mx-auto" />
          ) : (
            <div className="w-48 h-48 flex items-center justify-center text-slate-400 mx-auto">Cargando QR...</div>
          )}
          <p className="font-bold text-xs text-slate-900 mt-2">
            Muéstralo en caja
          </p>
          <p className="text-[11px] text-slate-400">
            El cajero lo escaneará para sumarte sellos
          </p>
        </div>
      </div>

      {/* 6. TU CÓDIGO DE INVITACIÓN (Exacto a la Imagen 5) */}
      <div className="px-5 mb-5">
        <div className="bg-[#121214] text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-white/10 flex items-center justify-between gap-3">
          <div className="space-y-1 pr-2">
            <h4 className="font-bold text-sm text-white tracking-tight flex items-center gap-1.5">
              <span>Tu código de invitación</span>
            </h4>
            <p className="text-[11px] text-white/60 leading-tight">
              Tu amigo lo dice al pagar su primera compra. Ganas 2 sellos (máx. 5 al mes).
            </p>
            <button
              onClick={shareViaWhatsApp}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-pink-400 hover:text-pink-300 pt-1"
            >
              <Share2 className="w-3 h-3" />
              <span>Compartir en WhatsApp</span>
            </button>
          </div>

          {/* Los 4 dígitos dorados grandes (Imagen 5) */}
          <div className="text-right shrink-0">
            <div 
              onClick={() => copyToClipboard(customer?.customer_code, 'code')}
              className="cursor-pointer font-mono text-2xl sm:text-3xl font-black text-amber-300 tracking-widest bg-white/5 py-1.5 px-3 rounded-xl border border-amber-300/30 hover:border-amber-300 transition-all flex items-center gap-1.5"
              title="Clic para copiar"
            >
              <span>{customer?.customer_code || '0197'}</span>
              {copiedCode && <Check className="w-4 h-4 text-emerald-400" />}
            </div>
            <span className="text-[9px] text-white/40 block mt-1">Toca para copiar</span>
          </div>
        </div>
      </div>

      {/* 7. TARJETA DE RECOMPENSA (Estilo cupón punteado de Imagen 3) */}
      <div className="px-5 mb-5">
        <div className="bg-white rounded-2xl p-4 border-2 border-dashed border-slate-300 flex items-center justify-between">
          <div>
            <span className="text-[9px] uppercase font-extrabold tracking-wider text-slate-400 block">
              TU PREMIO
            </span>
            <h4 className="font-bold text-sm text-slate-900">
              {settings?.reward_description || '20% de Descuento en tu próxima prenda'}
            </h4>
            <span className="text-[11px] text-slate-500">
              Al completar {settings?.stamps_target || 10} sellos
            </span>
          </div>
          <div className="text-right font-mono font-bold text-sm text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl">
            {customer?.current_stamps || 0}/{settings?.stamps_target || 10}
          </div>
        </div>
      </div>

      {/* 8. ACORDEONES: CÓMO FUNCIONA & CONDICIONES (Estilo Imagen 3) */}
      <div className="px-5 space-y-2 mb-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <button
            onClick={() => setOpenAccordion(openAccordion === 'how' ? null : 'how')}
            className="w-full flex items-center justify-between p-3.5 text-left text-xs font-bold text-slate-800"
          >
            <span>📖 Cómo funciona</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${openAccordion === 'how' ? 'rotate-180' : ''}`} />
          </button>
          {openAccordion === 'how' && (
            <div className="px-3.5 pb-3.5 text-xs text-slate-600 border-t border-slate-100 pt-2.5 space-y-1">
              <p>• 1 compra = 1 sello en tu tarjeta.</p>
              <p>• Invita a tus amigos con tu código de 4 dígitos ({customer?.customer_code}).</p>
              <p>• Cuando tu amigo compre, ¡ambos ganan 2 sellos de regalo!</p>
              <p>• Al completar 10 sellos, reclama tu recompensa en caja.</p>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <button
            onClick={() => setOpenAccordion(openAccordion === 'conditions' ? null : 'conditions')}
            className="w-full flex items-center justify-between p-3.5 text-left text-xs font-bold text-slate-800"
          >
            <span>📋 Condiciones</span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${openAccordion === 'conditions' ? 'rotate-180' : ''}`} />
          </button>
          {openAccordion === 'conditions' && (
            <div className="px-3.5 pb-3.5 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
              <p>{settings?.conditions || 'Válido en compras en tienda física. Presenta tu tarjeta digital o código antes de pagar. Los beneficios no son acumulables con otras ofertas.'}</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: Wallet Pass / Save to mobile */}
      {showWalletModal && (
        <WalletPassModal
          customer={customer}
          settings={settings}
          onClose={() => setShowWalletModal(false)}
        />
      )}
    </div>
  );
}
