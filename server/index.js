import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import store from './store.js';
import { calculateCustomerSegment, calculateHeatmapAndPeak, SEGMENT_CONFIG } from './analytics.js';
import {
  isGoogleWalletConfigured,
  createOrUpdateGoogleWalletSaveUrl,
  syncGoogleWalletClass,
  syncCustomerGoogleWallet
} from './googleWallet.js';
import { renderWalletStampsPng } from './walletStampImage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by');
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' })); // Permitir logos en base64 de buena resolución
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Cabeceras de seguridad HTTP
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Garantizar inicialización del almacén (Firebase Firestore, Turso Cloud o SQLite local)
app.use('/api', async (req, res, next) => {
  try {
    await store.ensureReady();
    next();
  } catch (err) {
    console.error('DB Init Error:', err);
    res.status(500).json({ error: 'Error conectando con la base de datos: ' + err.message });
  }
});

// ==================== SEGURIDAD Y AUTENTICACIÓN ADMIN ====================

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyStoredPin(inputPin, settings) {
  const candidate = String(inputPin || '');
  if (!candidate) return false;
  if (settings?.pin_hash && settings.pin_hash.includes(':')) {
    const [salt, storedHex] = settings.pin_hash.split(':');
    const derived = crypto.scryptSync(candidate, salt, 32);
    const storedBuf = Buffer.from(storedHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  const plain = String(settings?.pin || '1234');
  const a = Buffer.from(candidate);
  const b = Buffer.from(plain);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function createAdminToken() {
  const secret = await store.getAuthSecret();
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 12 // 12 horas
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

async function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const secret = await store.getAuthSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed.role === 'admin' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractAdminToken(req) {
  const cookieHeader = req.headers.cookie || '';
  const cookies = Object.fromEntries(
    cookieHeader.split(';').map((c) => {
      const idx = c.indexOf('=');
      if (idx === -1) return ['', ''];
      return [c.slice(0, idx).trim(), decodeURIComponent(c.slice(idx + 1).trim())];
    })
  );
  if (cookies.kass_admin_session) return cookies.kass_admin_session;
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

async function requireAdminAuth(req, res, next) {
  try {
    const token = extractAdminToken(req);
    if (!(await verifyAdminToken(token))) {
      return res.status(401).json({ error: 'Acceso denegado. Inicia sesión como administrador.' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function setAdminCookie(res, req, token) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `kass_admin_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Strict',
    'Max-Age=43200'
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

// Protección contra fuerza bruta en login
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.ip) || 'unknown';
}

function generateCustomerCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

// ==================== ENDPOINTS ====================

// 1. Obtener configuración pública del negocio y tarjeta
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await store.getBusinessSettings();
    const { pin, pin_hash, auth_secret, ...publicSettings } = settings;
    res.json(publicSettings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 1b. Servir banner exclusivo de Google Wallet por URL HTTPS pública (decoded desde Base64 si aplica)
app.get('/api/wallet-hero.jpg', async (req, res) => {
  try {
    const settings = await store.getBusinessSettings();
    const raw = (settings?.wallet_hero_url || '').trim();
    if (!raw) {
      return res.status(404).end();
    }
    if (/^https?:\/\//i.test(raw)) {
      return res.redirect(302, raw);
    }
    const match = raw.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      return res.status(404).end();
    }
    const mime = `image/${match[1]}`;
    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch (err) {
    res.status(500).end();
  }
});

// 1c. Imagen PNG dinámica (1032x336) con los sellitos dorados del cliente para Google Wallet
app.get('/api/wallet-stamps.png', (req, res) => {
  try {
    const rawTarget = Math.max(1, Math.min(16, Math.round(Number(req.query.target) || 10)));
    const rawFilled = Math.max(0, Math.min(20, Math.round(Number(req.query.filled) || 0)));
    const bgParam = String(req.query.bg || '121214').replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
    const accentParam = String(req.query.accent || 'f59e0b').replace(/[^0-9a-fA-F]/g, '').slice(0, 6);

    const png = renderWalletStampsPng({
      filled: Math.min(rawFilled, rawTarget),
      target: rawTarget,
      bgHex: bgParam.length === 6 ? `#${bgParam}` : '#121214',
      accentHex: accentParam.length === 6 ? `#${accentParam}` : '#f59e0b'
    });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(png);
  } catch (err) {
    res.status(500).end();
  }
});

// 2. Verificar sesión activa de administrador
app.get('/api/admin/session', async (req, res) => {
  try {
    const token = extractAdminToken(req);
    if (await verifyAdminToken(token)) {
      return res.json({ authenticated: true });
    }
    res.status(401).json({ authenticated: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. Iniciar sesión administrativo con PIN
async function handleAdminLogin(req, res) {
  try {
    const ip = getClientIp(req);
    const record = loginAttempts.get(ip);
    if (record && record.count >= MAX_LOGIN_ATTEMPTS && Date.now() < record.resetAt) {
      const minsLeft = Math.ceil((record.resetAt - Date.now()) / 60000);
      return res.status(429).json({
        error: `Demasiados intentos fallidos. Intenta de nuevo en ${minsLeft} minutos.`
      });
    }

    const { pin } = req.body;
    const settings = await store.getBusinessSettings();
    if (verifyStoredPin(pin, settings)) {
      loginAttempts.delete(ip);
      const token = await createAdminToken();
      setAdminCookie(res, req, token);
      res.json({ success: true });
    } else {
      const nextCount = (record && Date.now() < record.resetAt ? record.count : 0) + 1;
      loginAttempts.set(ip, { count: nextCount, resetAt: Date.now() + LOCK_DURATION_MS });
      res.status(401).json({ error: 'PIN de administrador incorrecto' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

app.post('/api/admin/login', handleAdminLogin);
app.post('/api/verify-pin', handleAdminLogin);

// 2c. Cerrar sesión administrativa
app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'kass_admin_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
  res.json({ success: true });
});

// 2d. Cambiar PIN/Contraseña administrativo (requiere sesión válida)
app.post('/api/admin/change-pin', requireAdminAuth, async (req, res) => {
  try {
    const { currentPin, newPin } = req.body;
    if (!newPin || String(newPin).trim().length < 4) {
      return res.status(400).json({ error: 'El nuevo PIN debe tener al menos 4 caracteres.' });
    }
    const settings = await store.getBusinessSettings();
    if (!verifyStoredPin(currentPin, settings)) {
      return res.status(401).json({ error: 'El PIN actual es incorrecto.' });
    }
    const newHash = hashPin(String(newPin).trim());
    await store.updateAdminPinHash(newHash);
    res.json({ success: true, message: 'PIN actualizado con seguridad.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2e. Estado de persistencia de la base de datos (Admin protegido)
app.get('/api/admin/db-status', requireAdminAuth, async (req, res) => {
  try {
    const health = store.getDatabaseHealth();
    const counts = await store.getDbCounts();
    res.json({ ...health, counts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2f. Exportar respaldo completo JSON (Admin protegido)
app.get('/api/admin/backup', requireAdminAuth, async (req, res) => {
  try {
    const backupData = await store.exportFullBackup();
    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="kass-backup-${dateTag}.json"`);
    res.json({
      exported_at: new Date().toISOString(),
      version: 2,
      ...backupData
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2g. Restaurar respaldo JSON (requiere sesión admin + PIN)
app.post('/api/admin/restore', requireAdminAuth, async (req, res) => {
  try {
    const { pin, backup } = req.body || {};
    const settings = await store.getBusinessSettings();
    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }
    if (!backup || typeof backup !== 'object') {
      return res.status(400).json({ error: 'Archivo de respaldo inválido.' });
    }
    const restored = await store.restoreFullBackup(backup);
    res.json({ success: true, restored });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Actualizar configuración (Admin protegido)
app.put('/api/settings', requireAdminAuth, async (req, res) => {
  try {
    const updated = await store.updateBusinessSettings(req.body);
    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    await syncGoogleWalletClass(updated, origin);
    const { pin, pin_hash, auth_secret, ...publicSettings } = updated;
    res.json(publicSettings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Listar clientes / buscar por nombre, teléfono o código (Admin protegido)
app.get('/api/customers', requireAdminAuth, async (req, res) => {
  try {
    const query = req.query.q?.trim() || '';
    const [rows, allHistory] = await Promise.all([
      store.listCustomers(query),
      store.getAllStampHistory()
    ]);

    const historyByCust = {};
    for (const h of allHistory) {
      if (!historyByCust[h.customer_id]) historyByCust[h.customer_id] = [];
      historyByCust[h.customer_id].push(h);
    }

    const customersWithSegment = rows.map((c) => {
      const hist = historyByCust[c.id] || [];
      const segment = calculateCustomerSegment(c, hist);
      return {
        ...c,
        segment
      };
    });

    res.json(customersWithSegment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Obtener cliente por ID o por Código Único (para la vista de tarjeta o escaneo)
app.get('/api/customers/:codeOrId', async (req, res) => {
  try {
    const customer = await store.findCustomerByCodeOrId(req.params.codeOrId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const [history, redemptions, totalReferredCount] = await Promise.all([
      store.getCustomerHistory(customer.id, 25),
      store.getCustomerRedemptions(customer.id),
      store.countReferredByCode(customer.customer_code)
    ]);

    let referrerName = null;
    if (customer.referred_by_code) {
      const ref = await store.findCustomerByCode(customer.referred_by_code);
      if (ref) referrerName = ref.name;
    }

    const segment = calculateCustomerSegment(customer, history);

    res.json({
      ...customer,
      referrer_name: referrerName,
      total_referred_friends: totalReferredCount,
      segment,
      history,
      redemptions
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5b. Generar enlace oficial de Google Wallet para la tarjeta del cliente
app.get('/api/customers/:codeOrId/google-wallet', async (req, res) => {
  try {
    const customer = await store.findCustomerByCodeOrId(req.params.codeOrId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    if (!isGoogleWalletConfigured()) {
      return res.status(503).json({
        configured: false,
        error: 'Google Wallet aún no tiene configuradas sus credenciales de emisor en el servidor.'
      });
    }

    const settings = await store.getBusinessSettings();
    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    const result = await createOrUpdateGoogleWalletSaveUrl({ customer, settings, origin });
    res.json({
      configured: true,
      saveUrl: result.saveUrl,
      objectSynced: Boolean(result.objectSynced),
      objectId: result.objectId,
      ...(result.syncError ? { syncError: result.syncError } : {})
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Registrar nuevo cliente (y aplicar código de referido si existe)
app.post('/api/customers', async (req, res) => {
  try {
    const { name, phone, email, referred_by_code } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'El nombre y el teléfono son obligatorios' });
    }

    const cleanPhone = phone.trim().replace(/\s+/g, '');
    const cleanName = name.trim();

    const existing = await store.findCustomerByPhone(cleanPhone);
    if (existing) {
      return res.status(409).json({
        error: 'Este número de teléfono ya está registrado',
        customer: existing
      });
    }

    const settings = await store.getBusinessSettings();
    const rewardsEnabled = settings.reward_invitations !== 0;
    const referralBonus = settings.referral_bonus || 2;

    let validReferralCode = null;
    let referrerCustomer = null;

    if (referred_by_code && referred_by_code.trim()) {
      const trimmedRef = referred_by_code.trim().toUpperCase();
      referrerCustomer = await store.findCustomerByCode(trimmedRef);
      if (!referrerCustomer) {
        return res.status(400).json({
          error: `El código de invitación "${trimmedRef}" no existe. Verifica los 4 dígitos o déjalo vacío.`
        });
      }
      validReferralCode = referrerCustomer.customer_code;
    }

    let newCode;
    let attempts = 0;
    while (attempts < 10) {
      newCode = generateCustomerCode();
      const codeCheck = await store.findCustomerByCode(newCode);
      if (!codeCheck) break;
      attempts++;
    }

    // Al registrarse como referido, queda en estado pendiente (referral_bonus_applied = 0)
    // hasta que administración compruebe el pago real en tienda y active los sellos desde Notificaciones.
    const newCustomer = await store.createCustomer({
      customer_code: newCode,
      name: cleanName,
      phone: cleanPhone,
      email: email?.trim() || null,
      referred_by_code: validReferralCode,
      referral_bonus_applied: 0,
      current_stamps: 0,
      total_stamps_earned: 0
    });

    res.status(201).json({
      ...newCustomer,
      referralBonusAwarded: 0,
      referralPendingApproval: Boolean(validReferralCode && rewardsEnabled),
      referrer_name: referrerCustomer?.name || null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6b. Asociar o corregir código de quien invitó a un cliente (Admin protegido)
app.post('/api/customers/:id/update-ref', requireAdminAuth, async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const rawCode = String(req.body?.referred_by_code || '').trim().toUpperCase();
    const customer = await store.findCustomerById(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    if (!rawCode) {
      return res.status(400).json({ error: 'Código de referido inválido' });
    }
    const referrer = await store.findCustomerByCode(rawCode);
    if (!referrer) {
      return res.status(404).json({ error: `El código "${rawCode}" no existe.` });
    }
    if (Number(referrer.id) === Number(customer.id)) {
      return res.status(400).json({ error: 'Un cliente no puede referirse a sí mismo.' });
    }

    const updated = await store.updateCustomer(customer.id, {
      referred_by_code: referrer.customer_code,
      referral_bonus_applied: 0
    });
    res.json({ success: true, customer: updated, referrer });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Registrar compra y agregar sellos (Admin protegido)
app.post('/api/customers/:id/stamp', requireAdminAuth, async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const { stamps_to_add = 1, purchase_amount = 0, note = 'Compra en tienda' } = req.body;

    const customer = await store.findCustomerById(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = await store.getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;
    const referralBonus = settings.referral_bonus || 2;
    const totalAddedToThisCustomer = Number(stamps_to_add);

    const newCurrentStamps = Number(customer.current_stamps || 0) + totalAddedToThisCustomer;
    const newTotalStamps = Number(customer.total_stamps_earned || 0) + totalAddedToThisCustomer;

    const updatedCustomer = await store.updateCustomer(customer.id, {
      current_stamps: newCurrentStamps,
      total_stamps_earned: newTotalStamps
    });

    await store.addStampHistory({
      customer_id: customer.id,
      type: 'PURCHASE',
      stamps_added: totalAddedToThisCustomer,
      note,
      purchase_amount: Number(purchase_amount) || 0
    });

    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    await syncCustomerGoogleWallet(updatedCustomer, settings, origin);

    const hasPendingReferral =
      Boolean(updatedCustomer.referred_by_code) &&
      Number(updatedCustomer.referral_bonus_applied || 0) === 0 &&
      settings.reward_invitations !== 0;

    res.json({
      success: true,
      customer: updatedCustomer,
      stampsAdded: totalAddedToThisCustomer,
      appliedReferralBonus: false,
      hasPendingReferral,
      referralBonusAmount: referralBonus,
      referrerAwarded: null,
      reachedTarget: updatedCustomer.current_stamps >= stampsTarget
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Canjear recompensa (Admin protegido)
app.post('/api/customers/:id/redeem', requireAdminAuth, async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const { reward_title, reward_type = 'DISCOUNT', details = '' } = req.body;

    const customer = await store.findCustomerById(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = await store.getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;

    if (customer.current_stamps < stampsTarget) {
      return res.status(400).json({
        error: `El cliente solo tiene ${customer.current_stamps} sellos. Necesita al menos ${stampsTarget} para canjear un premio.`
      });
    }

    if (!reward_title) {
      return res.status(400).json({ error: 'Debes seleccionar o especificar el premio a otorgar.' });
    }

    const remainingStamps = customer.current_stamps - stampsTarget;
    const completedCards = Number(customer.cards_completed || 0) + 1;

    const updated = await store.updateCustomer(customer.id, {
      current_stamps: remainingStamps,
      cards_completed: completedCards
    });

    await store.addRewardRedemption({
      customer_id: customer.id,
      reward_title,
      reward_type,
      details
    });

    await store.addStampHistory({
      customer_id: customer.id,
      type: 'REWARD_REDEEM',
      stamps_added: -stampsTarget,
      note: `Canje de premio: ${reward_title} ${details ? '(' + details + ')' : ''}`,
      purchase_amount: 0
    });

    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    await syncCustomerGoogleWallet(updated, settings, origin);

    res.json({
      success: true,
      message: '¡Premio canjeado con éxito!',
      customer: updated,
      redeemedReward: {
        title: reward_title,
        type: reward_type,
        details
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8b. Editar datos de un cliente (requiere sesión admin + código de ingreso/PIN)
app.put('/api/customers/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, phone, current_stamps, pin } = req.body || {};
    const settings = await store.getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = await store.findCustomerById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : existing.phone;
    const nextStamps = current_stamps !== undefined ? Math.max(0, Number(current_stamps) || 0) : existing.current_stamps;

    if (!nextName || !nextPhone) {
      return res.status(400).json({ error: 'Nombre y teléfono son obligatorios.' });
    }

    const updated = await store.updateCustomer(id, {
      name: nextName,
      phone: nextPhone,
      current_stamps: nextStamps
    });
    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    await syncCustomerGoogleWallet(updated, settings, origin);
    res.json({ success: true, customer: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8c. Eliminar cliente permanentemente (requiere sesión admin + código de ingreso/PIN)
app.delete('/api/customers/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const pin = req.body?.pin || req.headers['x-admin-pin'];
    const settings = await store.getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = await store.findCustomerById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    await store.deleteCustomerCascade(id);
    res.json({ success: true, message: `Cliente ${existing.name} eliminado.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function buildPendingReferralsList(allCustomers = [], allHistory = [], settings = {}) {
  const custByCode = new Map();
  for (const c of allCustomers) {
    if (c?.customer_code) {
      custByCode.set(String(c.customer_code).trim().toUpperCase(), c);
    }
  }

  const purchaseCountByCust = new Map();
  for (const h of allHistory) {
    if (h.type === 'PURCHASE' || h.type === 'PURCHASE_WITH_REFERRAL') {
      const cid = Number(h.customer_id);
      purchaseCountByCust.set(cid, (purchaseCountByCust.get(cid) || 0) + 1);
    }
  }

  const bonusAmount = Math.max(1, Number(settings?.referral_bonus || 2));
  const rewardsEnabled = settings?.reward_invitations !== 0;

  return allCustomers
    .filter((c) => Boolean(c.referred_by_code) && Number(c.referral_bonus_applied || 0) === 0)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || Number(b.id) - Number(a.id))
    .map((c) => {
      const refCode = String(c.referred_by_code || '').trim().toUpperCase();
      const referrer = custByCode.get(refCode) || null;
      const purchaseCount = purchaseCountByCust.get(Number(c.id)) || 0;
      return {
        id: c.id,
        customer_code: c.customer_code,
        name: c.name,
        phone: c.phone,
        current_stamps: Number(c.current_stamps || 0),
        total_stamps_earned: Number(c.total_stamps_earned || 0),
        purchase_count: purchaseCount,
        has_purchased: purchaseCount > 0 || Number(c.total_stamps_earned || 0) > 0,
        referred_by_code: refCode,
        referrer: referrer
          ? {
              id: referrer.id,
              customer_code: referrer.customer_code,
              name: referrer.name,
              phone: referrer.phone,
              current_stamps: Number(referrer.current_stamps || 0)
            }
          : null,
        bonus_amount: bonusAmount,
        rewards_enabled: rewardsEnabled,
        created_at: c.created_at
      };
    });
}

// 9. Estadísticas generales para el panel (Admin protegido)
app.get('/api/stats', requireAdminAuth, async (req, res) => {
  try {
    const [allCustomers, allHistory, allRedemptions, settings] = await Promise.all([
      store.listCustomers(''),
      store.getAllStampHistory(),
      store.getAllRewardRedemptions(),
      store.getBusinessSettings()
    ]);

    const totalCustomers = allCustomers.length;
    const totalStampsGiven = allCustomers.reduce((sum, c) => sum + Number(c.total_stamps_earned || 0), 0);
    const totalRedemptions = allRedemptions.length;
    const totalReferrals = allCustomers.filter(
      (c) => Boolean(c.referred_by_code) && Number(c.referral_bonus_applied) === 1
    ).length;
    const pendingReferrals = buildPendingReferralsList(allCustomers, allHistory, settings);

    const stampsTarget = settings.stamps_target || 10;
    const readyToRedeem = allCustomers.filter((c) => Number(c.current_stamps || 0) >= stampsTarget).length;

    const custMap = new Map();
    for (const c of allCustomers) {
      custMap.set(Number(c.id), c);
    }

    const historyByCust = {};
    for (const h of allHistory) {
      if (!historyByCust[h.customer_id]) historyByCust[h.customer_id] = [];
      historyByCust[h.customer_id].push(h);
    }

    const counts = {
      new: 0,
      loyal: 0,
      regular: 0,
      at_risk: 0,
      dormant: 0,
      lost: 0
    };

    allCustomers.forEach((c) => {
      const hist = historyByCust[c.id] || [];
      const segment = calculateCustomerSegment(c, hist);
      if (counts[segment.key] !== undefined) {
        counts[segment.key]++;
      }
    });

    const totalActive = Math.max(1, allCustomers.length);
    const percentages = {
      new: Math.round((counts.new / totalActive) * 100),
      loyal: Math.round((counts.loyal / totalActive) * 100),
      regular: Math.round((counts.regular / totalActive) * 100),
      at_risk: Math.round((counts.at_risk / totalActive) * 100),
      dormant: Math.round((counts.dormant / totalActive) * 100),
      lost: Math.round((counts.lost / totalActive) * 100)
    };

    const heatmapAnalytics = calculateHeatmapAndPeak(allHistory);

    const recentActivity = [...allHistory]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id)
      .slice(0, 10)
      .map((h) => {
        const cust = custMap.get(Number(h.customer_id));
        return {
          ...h,
          customer_name: cust?.name || 'Cliente',
          customer_code: cust?.customer_code || ''
        };
      })
      .filter((h) => custMap.has(Number(h.customer_id)));

    res.json({
      totalCustomers,
      totalStampsGiven,
      totalRedemptions,
      totalReferrals,
      pendingReferralsCount: pendingReferrals.length,
      readyToRedeem,
      retention_metrics: {
        counts,
        percentages,
        total: allCustomers.length,
        config: SEGMENT_CONFIG
      },
      heatmap_analytics: heatmapAnalytics,
      recentActivity
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9b. Notificaciones de referidos pendientes por verificar compra/pago (Admin protegido)
app.get('/api/admin/referrals/pending', requireAdminAuth, async (req, res) => {
  try {
    const [allCustomers, allHistory, settings] = await Promise.all([
      store.listCustomers(''),
      store.getAllStampHistory(),
      store.getBusinessSettings()
    ]);
    const pending = buildPendingReferralsList(allCustomers, allHistory, settings);
    res.json({ pending, count: pending.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9c. Aprobar referido tras comprobar compra/pago real: activa +N sellos a ambos (Admin protegido)
app.post('/api/admin/referrals/:id/approve', requireAdminAuth, async (req, res) => {
  try {
    const invitedId = Number(req.params.id);
    const invited = await store.findCustomerById(invitedId);
    if (!invited) {
      return res.status(404).json({ error: 'Cliente invitado no encontrado.' });
    }
    if (!invited.referred_by_code) {
      return res.status(400).json({ error: 'Este cliente no tiene código de referido asociado.' });
    }
    if (Number(invited.referral_bonus_applied || 0) === 1) {
      return res.status(409).json({ error: 'Este bono de referido ya fue activado anteriormente.' });
    }

    const referrer = await store.findCustomerByCode(invited.referred_by_code);
    if (!referrer) {
      return res.status(404).json({ error: `No se encontró al invitador con código ${invited.referred_by_code}.` });
    }

    const settings = await store.getBusinessSettings();
    const bonus = Math.max(1, Number(req.body?.bonus_stamps || settings?.referral_bonus || 2));

    const updatedInvited = await store.updateCustomer(invited.id, {
      current_stamps: Number(invited.current_stamps || 0) + bonus,
      total_stamps_earned: Number(invited.total_stamps_earned || 0) + bonus,
      referral_bonus_applied: 1
    });

    const updatedReferrer = await store.updateCustomer(referrer.id, {
      current_stamps: Number(referrer.current_stamps || 0) + bonus,
      total_stamps_earned: Number(referrer.total_stamps_earned || 0) + bonus
    });

    await Promise.all([
      store.addStampHistory({
        customer_id: invited.id,
        type: 'REFERRAL_BONUS',
        stamps_added: bonus,
        note: `🎁 Bono de referido activado tras pago verificado (invitado por ${referrer.name}).`,
        purchase_amount: 0
      }),
      store.addStampHistory({
        customer_id: referrer.id,
        type: 'REFERRAL_BONUS',
        stamps_added: bonus,
        note: `🎁 ¡Premio por referido activado! ${invited.name} confirmó y pagó su compra.`,
        purchase_amount: 0
      })
    ]);

    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    await Promise.allSettled([
      syncCustomerGoogleWallet(updatedInvited, settings, origin),
      syncCustomerGoogleWallet(updatedReferrer, settings, origin)
    ]);

    res.json({
      success: true,
      bonusAwarded: bonus,
      invitedCustomer: updatedInvited,
      referrerCustomer: updatedReferrer
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9d. Descartar referido pendiente sin acreditar sellos (Admin protegido)
app.post('/api/admin/referrals/:id/dismiss', requireAdminAuth, async (req, res) => {
  try {
    const invitedId = Number(req.params.id);
    const invited = await store.findCustomerById(invitedId);
    if (!invited) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    if (Number(invited.referral_bonus_applied || 0) === 1) {
      return res.status(409).json({ error: 'Este referido ya fue activado y no se puede descartar.' });
    }

    const updated = await store.updateCustomer(invited.id, { referral_bonus_applied: -1 });
    res.json({ success: true, customer: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Promociones y Notificaciones para clientas
app.get('/api/promotions', async (req, res) => {
  try {
    const rows = await store.listActivePromotions(10);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/promotions', requireAdminAuth, async (req, res) => {
  try {
    const { title, message, image_url = '' } = req.body;
    if (!title?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'El título y el mensaje de la promoción son obligatorios.' });
    }
    const created = await store.createPromotion({ title, message, image_url });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/promotions/:id', requireAdminAuth, async (req, res) => {
  try {
    await store.deletePromotion(Number(req.params.id));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Servir frontend en producción si existe la carpeta dist
const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(distPath, 'index.html'), (err) => {
    if (err) {
      res.status(200).send('API de Kass moda y estilo activa. En desarrollo, abre http://localhost:5173');
    }
  });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`✨ Servidor de Kass moda y estilo corriendo en http://localhost:${PORT}`);
  });
}

export default app;
