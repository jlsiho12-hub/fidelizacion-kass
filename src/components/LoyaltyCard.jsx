import React from 'react';
import { Gift, Check, Star, Heart, Sparkles, ShoppingBag } from 'lucide-react';

export default function LoyaltyCard({
  settings = {},
  customer = null,
  previewStamps = null,
  qrUrl = ''
}) {
  const currentStamps = previewStamps !== null
    ? previewStamps
    : (customer?.current_stamps || 0);

  const target = settings?.stamps_target || 10;
  const isComplete = currentStamps >= target;
  const remaining = Math.max(0, target - currentStamps);

  const stickerType = settings?.sticker_type || 'check';
  const stickerEmoji = settings?.sticker_emoji || '👗';
  const stickerColor = settings?.sticker_color || '#d4af37';
  const effectiveImage = settings?.sticker_image_url || settings?.logo_url || '';
  const stampShape = settings?.stamp_shape || 'circle';
  const cardBgColor = settings?.card_bg_color || '#09090b';

  const getShapeClass = () => {
    if (stampShape === 'squircle') return 'rounded-2xl';
    if (stampShape === 'diamond') return 'rotate-45 rounded-lg';
    return 'rounded-full';
  };

  const renderStamp = (index) => {
    const stampNum = index + 1;
    const isEarned = stampNum <= currentStamps;
    const isTarget = stampNum === target;
    const shapeClass = getShapeClass();

    if (isEarned) {
      if (isTarget) {
        return (
          <div className={`w-full h-full ${shapeClass} flex items-center justify-center bg-gradient-to-br from-[#f6e095] via-[#d4af37] to-[#9b7418] text-stone-950 shadow-lg shadow-amber-500/30 border-2 border-[#fff3c4] animate-bounce-short`}>
            <Gift className={`w-5 h-5 ${stampShape === 'diamond' ? '-rotate-45' : ''}`} />
          </div>
        );
      }

      if (stickerType === 'image' && effectiveImage) {
        return (
          <div
            className={`w-full h-full ${shapeClass} overflow-hidden p-1 border-2 border-[#f6e095] shadow-md flex items-center justify-center`}
            style={{ backgroundColor: stickerColor }}
          >
            <img
              src={effectiveImage}
              alt="Logo Marca"
              className={`w-full h-full object-contain ${stampShape === 'diamond' ? '-rotate-45 scale-125' : ''}`}
            />
          </div>
        );
      }

      if (stickerType === 'emoji') {
        return (
          <div
            className={`w-full h-full ${shapeClass} flex items-center justify-center text-lg shadow-md border-2 border-[#f6e095]`}
            style={{ backgroundColor: stickerColor }}
          >
            <span className={`leading-none ${stampShape === 'diamond' ? '-rotate-45' : ''}`}>
              {stickerEmoji}
            </span>
          </div>
        );
      }

      if (stickerType === 'star') {
        return (
          <div
            className={`w-full h-full ${shapeClass} flex items-center justify-center shadow-md border-2 border-[#f6e095]`}
            style={{ backgroundColor: stickerColor }}
          >
            <Star className={`w-4 h-4 text-stone-950 fill-stone-950 ${stampShape === 'diamond' ? '-rotate-45' : ''}`} />
          </div>
        );
      }

      if (stickerType === 'heart') {
        return (
          <div
            className={`w-full h-full ${shapeClass} flex items-center justify-center shadow-md border-2 border-[#f6e095]`}
            style={{ backgroundColor: stickerColor }}
          >
            <Heart className={`w-4 h-4 text-stone-950 fill-stone-950 ${stampShape === 'diamond' ? '-rotate-45' : ''}`} />
          </div>
        );
      }

      // Default Gold Luxury: Sello dorado metálico con Check o Bolsa
      return (
        <div
          className={`w-full h-full ${shapeClass} flex items-center justify-center shadow-md shadow-amber-500/20 border-2 border-[#fff0b8] bg-gradient-to-br from-[#f6e095] via-[#d4af37] to-[#a67c1e]`}
        >
          <Check className={`w-4 h-4 text-stone-950 stroke-[3.5] ${stampShape === 'diamond' ? '-rotate-45' : ''}`} />
        </div>
      );
    }

    // Casilla pendiente: Círculo borde dorado con ícono de bolsa de compras dorada (idéntico al diseño Kass Gold VIP)
    return (
      <div className={`w-full h-full ${shapeClass} border-[1.5px] border-[#d4af37]/80 bg-black/50 flex items-center justify-center transition-all`}>
        <ShoppingBag className={`w-4 h-4 text-[#d4af37]/85 stroke-[1.5] ${stampShape === 'diamond' ? '-rotate-45' : ''}`} />
      </div>
    );
  };

  return (
    <div
      className="rounded-[28px] border-2 border-[#d4af37] p-5 sm:p-6 text-white relative overflow-hidden shadow-2xl shadow-black/60 transition-all duration-300"
      style={{
        background: `radial-gradient(circle at 30% 20%, rgba(212, 175, 55, 0.12), transparent 55%), linear-gradient(155deg, ${cardBgColor} 0%, #050506 100%)`
      }}
    >
      {/* Cinta dorada metálica esquina superior izquierda (SVG fiel al diseño Kass) */}
      <svg className="absolute -top-1 -left-1 w-32 h-24 pointer-events-none opacity-95" viewBox="0 0 160 120" fill="none">
        <defs>
          <linearGradient id="goldRibbonTop" x1="0" y1="0" x2="160" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f5de92" />
            <stop offset="45%" stopColor="#c99b32" />
            <stop offset="100%" stopColor="#6b4e11" />
          </linearGradient>
        </defs>
        <path d="M0 0H125C85 28 45 55 0 95V0Z" fill="url(#goldRibbonTop)" opacity="0.88" />
        <path d="M0 15C45 10 85 5 118 0C78 24 38 48 0 72V15Z" fill="#09090b" opacity="0.85" />
        <path d="M0 0H85C55 20 28 38 0 58V0Z" fill="url(#goldRibbonTop)" opacity="0.6" />
      </svg>

      {/* Cinta dorada metálica esquina inferior derecha */}
      <svg className="absolute -bottom-1 -right-1 w-36 h-28 pointer-events-none opacity-95" viewBox="0 0 180 140" fill="none">
        <defs>
          <linearGradient id="goldRibbonBot" x1="180" y1="140" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f5de92" />
            <stop offset="50%" stopColor="#c99b32" />
            <stop offset="100%" stopColor="#5c420c" />
          </linearGradient>
        </defs>
        <path d="M180 140H45C95 108 135 65 180 10V140Z" fill="url(#goldRibbonBot)" opacity="0.9" />
        <path d="M180 120C132 125 98 132 72 140C115 105 148 68 180 34V120Z" fill="#09090b" opacity="0.85" />
      </svg>

      {/* Encabezado Kass MODA & ESTILO + Tarjeta de Fidelización */}
      <div className="relative z-10 text-center pt-1 pb-3">
        <div className="flex items-center justify-end absolute right-0 top-0">
          {isComplete ? (
            <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#f6e095] to-[#d4af37] text-stone-950 text-[10px] font-black uppercase tracking-wider shadow">
              Premio Listo
            </span>
          ) : (
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#d4af37]/15 text-[#f6e095] border border-[#d4af37]/40">
              {String(currentStamps).padStart(2, '0')}/{String(target).padStart(2, '0')}
            </span>
          )}
        </div>

        <h2
          className="text-4xl sm:text-5xl text-[#e5c158] leading-none drop-shadow-sm"
          style={{ fontFamily: "'Great Vibes', 'Playfair Display', Georgia, cursive" }}
        >
          Kass
        </h2>
        <p className="text-[10px] font-bold tracking-[0.35em] text-[#f3d98b] uppercase mt-1">
          MODA &amp; ESTILO
        </p>

        <div className="w-4/5 mx-auto h-[1px] bg-gradient-to-r from-transparent via-[#d4af37]/70 to-transparent my-2.5" />

        <p className="text-[11px] font-semibold tracking-[0.28em] text-[#f3d98b]/90 uppercase">
          TARJETA DE FIDELIZACIÓN
        </p>
      </div>

      {/* Micro-copy de Progreso y Gamificación */}
      <div className="relative z-10 mb-3">
        {isComplete ? (
          <div className="py-1.5 px-3 rounded-full bg-gradient-to-r from-[#f6e095] to-[#d4af37] text-stone-950 font-black text-[11px] text-center flex items-center justify-center gap-1.5 shadow-lg animate-pulse">
            <Sparkles className="w-3.5 h-3.5 fill-stone-950" />
            <span>¡TARJETA COMPLETA! PREMIO LISTO 🎉</span>
          </div>
        ) : remaining <= 2 ? (
          <div className="py-1.5 px-3 rounded-2xl bg-[#d4af37]/15 border border-[#d4af37]/60 text-center animate-pulse">
            <span className="text-[10px] tracking-widest uppercase text-[#f6e095] font-black block">
              TE FALTAN: {remaining} {remaining === 1 ? 'SELLO' : 'SELLOS'}
            </span>
            <span className="text-white text-[11px] font-bold">
              ✨ ¡Estás a solo {remaining === 1 ? '1 compra' : '2 compras'} de tu regalo! 🎉
            </span>
          </div>
        ) : (
          <div className="py-1 px-3 rounded-full bg-white/5 border border-[#d4af37]/30 text-center">
            <span className="text-[10px] font-black tracking-widest text-[#f6e095] uppercase">
              TE FALTAN: {remaining} {remaining === 1 ? 'SELLO' : 'SELLOS'}
            </span>
          </div>
        )}
      </div>

      {/* Grid de 10 Sellos (2 filas x 5 columnas) */}
      <div className="grid grid-cols-5 gap-2.5 sm:gap-3 py-2 mb-3 relative z-10 max-w-[290px] mx-auto">
        {Array.from({ length: target }).map((_, index) => (
          <div key={index} className="aspect-square flex items-center justify-center">
            {renderStamp(index)}
          </div>
        ))}
      </div>

      {/* Píldora dorada de premio */}
      <div className="relative z-10 mx-auto max-w-[300px] mb-4">
        <div className="rounded-full border border-[#d4af37]/80 bg-black/50 px-3.5 py-2 flex items-center gap-2.5 shadow-inner">
          <div className="pr-2 border-r border-[#d4af37]/50 shrink-0">
            <Gift className="w-5 h-5 text-[#e5c158] stroke-[1.5]" />
          </div>
          <p className="text-[11px] text-[#f7e7b4] leading-tight text-center flex-1 font-medium">
            {settings?.how_it_works || `Completa los ${target} sellos y recibe un premio especial`} <span className="text-[#e5c158]">♡</span>
          </p>
        </div>
      </div>

      {/* Recuadro dorado central para el QR de la clienta */}
      <div className="relative z-10 flex items-center justify-center gap-3 mb-3">
        <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#d4af37]/60" />
        <div className="w-24 h-24 rounded-2xl border-2 border-[#d4af37] bg-white p-1.5 flex items-center justify-center shadow-lg shadow-black/50 overflow-hidden">
          {qrUrl ? (
            <img src={qrUrl} alt="QR Cliente" className="w-full h-full object-contain" />
          ) : (
            <div className="w-full h-full rounded-xl bg-[#09090b] flex flex-col items-center justify-center text-[#d4af37]">
              <span className="font-mono text-xs font-black tracking-widest">
                {customer?.customer_code || 'KASS'}
              </span>
              <span className="text-[8px] uppercase tracking-wider opacity-70">QR VIP</span>
            </div>
          )}
        </div>
        <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#d4af37]/60" />
      </div>

      {/* Firma cursiva dorada inferior */}
      <div className="relative z-10 text-center pt-1">
        <p
          className="text-xl sm:text-2xl text-[#e5c158] leading-snug"
          style={{ fontFamily: "'Great Vibes', 'Playfair Display', Georgia, cursive" }}
        >
          Gracias por ser parte de nuestra familia
        </p>
        <div className="w-32 mx-auto h-[1px] bg-gradient-to-r from-transparent via-[#d4af37]/60 to-transparent mt-1" />
      </div>
    </div>
  );
}
