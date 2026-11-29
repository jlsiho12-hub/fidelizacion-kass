import React, { useState } from 'react';
import { Smartphone, Download, Check } from 'lucide-react';
import { generateQrDataUrl } from '../utils/themeUtils';

export default function WalletPassModal({ customer, settings, onClose }) {
  const [downloading, setDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Descargar tarjeta digital VIP negra y dorada (Kass Gold VIP) para guardar en galería/álbum
  const downloadDigitalPassImage = async () => {
    setDownloading(true);
    try {
      const qrDataUrl = await generateQrDataUrl(customer?.customer_code || '0000', {
        width: 300,
        darkColor: '#09090b'
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = 640;
      canvas.height = 1020;

      // Fondo negro satinado con brillo radial sutil
      const bgGrad = ctx.createLinearGradient(0, 0, 640, 1020);
      bgGrad.addColorStop(0, '#141416');
      bgGrad.addColorStop(0.5, '#09090b');
      bgGrad.addColorStop(1, '#040405');
      ctx.fillStyle = bgGrad;
      ctx.roundRect ? ctx.roundRect(12, 12, 616, 996, 40) : ctx.fillRect(12, 12, 616, 996);
      ctx.fill();

      // Cintas doradas esquina superior izquierda y esquina inferior derecha
      const ribbonGrad = ctx.createLinearGradient(0, 0, 220, 220);
      ribbonGrad.addColorStop(0, '#f6e095');
      ribbonGrad.addColorStop(0.5, '#d4af37');
      ribbonGrad.addColorStop(1, '#7a5912');
      ctx.fillStyle = ribbonGrad;
      ctx.beginPath();
      ctx.moveTo(12, 12);
      ctx.lineTo(210, 12);
      ctx.quadraticCurveTo(110, 80, 12, 180);
      ctx.closePath();
      ctx.fill();

      const botGrad = ctx.createLinearGradient(420, 820, 628, 1008);
      botGrad.addColorStop(0, '#7a5912');
      botGrad.addColorStop(0.5, '#d4af37');
      botGrad.addColorStop(1, '#f6e095');
      ctx.fillStyle = botGrad;
      ctx.beginPath();
      ctx.moveTo(628, 1008);
      ctx.lineTo(410, 1008);
      ctx.quadraticCurveTo(530, 920, 628, 800);
      ctx.closePath();
      ctx.fill();

      // Borde exterior dorado metálico
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#d4af37';
      ctx.roundRect ? ctx.roundRect(12, 12, 616, 996, 40) : ctx.strokeRect(12, 12, 616, 996);
      ctx.stroke();

      // Título Kass MODA & ESTILO
      ctx.fillStyle = '#e5c158';
      ctx.font = 'italic bold 66px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Kass', 320, 115);

      ctx.fillStyle = '#f3d98b';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('MODA & ESTILO', 320, 152);

      // Línea divisoria dorada
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(100, 178);
      ctx.lineTo(540, 178);
      ctx.stroke();

      ctx.fillStyle = '#f3d98b';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('TARJETA DE FIDELIZACIÓN', 320, 212);

      // Nombre y Código del cliente
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(customer?.name || 'Cliente VIP', 320, 258);

      ctx.fillStyle = '#d4af37';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`CÓDIGO: ${customer?.customer_code || '0000'}`, 320, 286);

      // Grid de 10 sellos (2 filas x 5)
      const target = settings?.stamps_target || 10;
      const earned = customer?.current_stamps || 0;
      const startX = 115;
      const startY = 345;
      const stepX = 102;
      const stepY = 92;

      for (let i = 0; i < Math.min(10, target); i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const cx = startX + col * stepX;
        const cy = startY + row * stepY;
        const isMarked = i + 1 <= earned;

        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        if (isMarked) {
          ctx.fillStyle = '#d4af37';
          ctx.fill();
          ctx.strokeStyle = '#fff0b8';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = '#09090b';
          ctx.font = 'bold 28px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('✓', cx, cy + 10);
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fill();
          ctx.strokeStyle = '#d4af37';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = 'rgba(212, 175, 55, 0.7)';
          ctx.font = '14px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), cx, cy + 5);
        }
      }

      // Píldora dorada de premio
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.roundRect ? ctx.roundRect(70, 505, 500, 72, 36) : ctx.fillRect(70, 505, 500, 72);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f7e7b4';
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🎁  Completa ${target} sellos y recibe un premio especial ♡`, 320, 547);

      // Marco dorado del QR
      ctx.fillStyle = '#ffffff';
      ctx.roundRect ? ctx.roundRect(195, 610, 250, 250, 26) : ctx.fillRect(195, 610, 250, 250);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#d4af37';
      ctx.stroke();

      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.drawImage(qrImg, 210, 625, 220, 220);

        // Firma cursiva dorada inferior
        ctx.fillStyle = '#e5c158';
        ctx.font = 'italic 30px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('Gracias por ser parte de nuestra familia', 320, 935);

        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `Tarjeta_Kass_Gold_${customer?.customer_code || 'VIP'}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setDownloadSuccess(true);
        setDownloading(false);
        setTimeout(() => setDownloadSuccess(false), 3500);
      };
      qrImg.src = qrDataUrl;
    } catch (e) {
      console.error(e);
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0d0d10] border border-[#d4af37]/40 rounded-3xl p-6 sm:p-7 max-w-md w-full relative shadow-2xl space-y-5">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 text-white/60 hover:text-white flex items-center justify-center"
        >
          ✕
        </button>

        <div className="text-center">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#d4af37] to-[#f6e095] text-stone-950 flex items-center justify-center mx-auto mb-3 shadow-lg">
            <Smartphone className="w-7 h-7" />
          </div>
          <h3 className="font-serif font-bold text-xl sm:text-2xl text-white">
            Lleva tu Tarjeta en el Celular
          </h3>
          <p className="text-xs text-white/60 mt-1">
            Guárdala directo en tu teléfono sin instalar aplicaciones externas ni crear cuentas.
          </p>
        </div>

        {/* Opciones simples sin fricción */}
        <div className="space-y-3">
          {/* Opción 1: Pantalla de Inicio (App directa) */}
          <div className="p-4 rounded-2xl bg-black/50 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#d4af37]"></span>
                Opción 1: Guardar en Pantalla de Inicio
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#d4af37]/20 text-[#f6e095]">
                Recomendada
              </span>
            </div>
            <p className="text-[11px] text-white/65 leading-relaxed">
              En Chrome o Safari, toca <strong>Compartir / Menú (⋮ o ⎋)</strong> y elige <strong>"Agregar a pantalla de inicio"</strong>. Tendrás el ícono directo de <strong>Kass moda y estilo</strong> con tus sellos siempre actualizados.
            </p>
          </div>

          {/* Opción 2: Descargar Tarjeta Kass Gold VIP en Imagen */}
          <div className="p-4 rounded-2xl bg-black/50 border border-[#d4af37]/30 space-y-3">
            <span className="text-xs font-bold text-white flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              Opción 2: Descargar tu Tarjeta Gold VIP
            </span>
            <p className="text-[11px] text-white/65 leading-relaxed">
              Descarga una imagen en alta calidad con tu código QR y tus sellos actuales para mostrarla en caja incluso sin internet.
            </p>

            <button
              onClick={downloadDigitalPassImage}
              disabled={downloading}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#d4af37] via-[#f0cf70] to-[#c4972a] hover:brightness-110 text-stone-950 font-extrabold text-xs shadow-md flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
            >
              {downloading ? (
                <span>Generando tarjeta VIP...</span>
              ) : downloadSuccess ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>¡Tarjeta Guardada en tu Galería!</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Descargar Tarjeta Kass Gold VIP</span>
                </>
              )}
            </button>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white/80 text-xs font-bold transition-colors"
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}
