import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dbGet,
  dbAll,
  dbRun,
  ensureDBReady,
  getDatabaseHealth,
  getBusinessSettings,
  updateBusinessSettings
} from './db.js';
import { calculateCustomerSegment, calculateHeatmapAndPeak, SEGMENT_CONFIG } from './analytics.js';
import { seedDemoDataIfNeeded } from './seedData.js';
import { isGoogleWalletConfigured, createGoogleWalletSaveUrl } from './googleWallet.js';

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

// Garantizar inicialización de BD (Turso Cloud o SQLite local) antes de cada petición API
app.use('/api', async (req, res, next) => {
  try {
    await ensureDBReady();
    if (process.env.SEED_DEMO_DATA === 'true') {
      await seedDemoDataIfNeeded();
    }
    next();
  } catch (err) {
    console.error('DB Init Error:', err);
    res.status(500).json({ error: 'Error conectando con la base de datos: ' + err.message });
  }
});

// ==================== SEGURIDAD Y AUTENTICACIÓN ADMIN ====================

async function getAuthSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const row = await dbGet('SELECT auth_secret FROM business_settings WHERE id = 1');
  if (row?.auth_secret) return row.auth_secret;
  const generated = crypto.randomBytes(32).toString('hex');
  await dbRun('UPDATE business_settings SET auth_secret = ? WHERE id = 1', [generated]);
  return generated;
}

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
  const secret = await getAuthSecret();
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
  const secret = await getAuthSecret();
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

// Generar código numérico único de 4 dígitos
function generateCustomerCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

// ==================== ENDPOINTS ====================

// 1. Obtener configuración pública del negocio y tarjeta
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await getBusinessSettings();
    const { pin, pin_hash, auth_secret, ...publicSettings } = settings;
    res.json(publicSettings);
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    const settings = await getBusinessSettings();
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
    const settings = await getBusinessSettings();
    if (!verifyStoredPin(currentPin, settings)) {
      return res.status(401).json({ error: 'El PIN actual es incorrecto.' });
    }
    const newHash = hashPin(String(newPin).trim());
    await dbRun('UPDATE business_settings SET pin_hash = ?, pin = ? WHERE id = 1', [newHash, '']);
    res.json({ success: true, message: 'PIN actualizado con seguridad.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2e. Estado de persistencia de la base de datos (Admin protegido)
app.get('/api/admin/db-status', requireAdminAuth, async (req, res) => {
  try {
    const health = getDatabaseHealth();
    const custCount = await dbGet('SELECT COUNT(*) as count FROM customers');
    const histCount = await dbGet('SELECT COUNT(*) as count FROM stamp_history');
    const redCount = await dbGet('SELECT COUNT(*) as count FROM reward_redemptions');
    const promoCount = await dbGet('SELECT COUNT(*) as count FROM promotions');
    res.json({
      ...health,
      counts: {
        customers: Number(custCount?.count || 0),
        stamp_history: Number(histCount?.count || 0),
        reward_redemptions: Number(redCount?.count || 0),
        promotions: Number(promoCount?.count || 0)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2f. Exportar respaldo completo JSON (Admin protegido)
app.get('/api/admin/backup', requireAdminAuth, async (req, res) => {
  try {
    const settings = await getBusinessSettings();
    const { pin, pin_hash, auth_secret, ...publicSettings } = settings || {};
    const customers = await dbAll('SELECT * FROM customers ORDER BY id ASC');
    const stamp_history = await dbAll('SELECT * FROM stamp_history ORDER BY id ASC');
    const reward_redemptions = await dbAll('SELECT * FROM reward_redemptions ORDER BY id ASC');
    const promotions = await dbAll('SELECT * FROM promotions ORDER BY id ASC');

    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="kass-backup-${dateTag}.json"`);
    res.json({
      exported_at: new Date().toISOString(),
      version: 2,
      business_settings: publicSettings,
      customers,
      stamp_history,
      reward_redemptions,
      promotions
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2g. Restaurar respaldo JSON (requiere sesión admin + PIN)
app.post('/api/admin/restore', requireAdminAuth, async (req, res) => {
  try {
    const { pin, backup } = req.body || {};
    const settings = await getBusinessSettings();
    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }
    if (!backup || typeof backup !== 'object') {
      return res.status(400).json({ error: 'Archivo de respaldo inválido.' });
    }

    if (backup.business_settings && typeof backup.business_settings === 'object') {
      await updateBusinessSettings(backup.business_settings);
    }

    const customers = Array.isArray(backup.customers) ? backup.customers : [];
    for (const c of customers) {
      await dbRun(
        `
        INSERT OR REPLACE INTO customers (
          id, customer_code, name, phone, email, current_stamps,
          total_stamps_earned, cards_completed, referred_by_code,
          referral_bonus_applied, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          c.id,
          c.customer_code,
          c.name,
          c.phone,
          c.email ?? null,
          Number(c.current_stamps || 0),
          Number(c.total_stamps_earned || 0),
          Number(c.cards_completed || 0),
          c.referred_by_code ?? null,
          Number(c.referral_bonus_applied || 0),
          c.created_at || new Date().toISOString()
        ]
      );
    }

    const history = Array.isArray(backup.stamp_history) ? backup.stamp_history : [];
    for (const h of history) {
      await dbRun(
        `
        INSERT OR REPLACE INTO stamp_history (
          id, customer_id, type, stamps_added, note, purchase_amount, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
        [
          h.id,
          h.customer_id,
          h.type || 'PURCHASE',
          Number(h.stamps_added || 0),
          h.note ?? '',
          Number(h.purchase_amount || 0),
          h.created_at || new Date().toISOString()
        ]
      );
    }

    const redemptions = Array.isArray(backup.reward_redemptions) ? backup.reward_redemptions : [];
    for (const r of redemptions) {
      await dbRun(
        `
        INSERT OR REPLACE INTO reward_redemptions (
          id, customer_id, reward_title, reward_type, details, redeemed_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `,
        [
          r.id,
          r.customer_id,
          r.reward_title,
          r.reward_type ?? 'DISCOUNT',
          r.details ?? '',
          r.redeemed_at || new Date().toISOString()
        ]
      );
    }

    const promotions = Array.isArray(backup.promotions) ? backup.promotions : [];
    for (const p of promotions) {
      await dbRun(
        `
        INSERT OR REPLACE INTO promotions (
          id, title, message, image_url, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `,
        [
          p.id,
          p.title,
          p.message,
          p.image_url ?? '',
          p.active !== undefined ? Number(p.active) : 1,
          p.created_at || new Date().toISOString()
        ]
      );
    }

    res.json({
      success: true,
      restored: {
        customers: customers.length,
        stamp_history: history.length,
        reward_redemptions: redemptions.length,
        promotions: promotions.length
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Actualizar configuración (Admin protegido)
app.put('/api/settings', requireAdminAuth, async (req, res) => {
  try {
    const updated = await updateBusinessSettings(req.body);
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
    let rows;
    if (query) {
      const search = `%${query}%`;
      rows = await dbAll(
        `
        SELECT * FROM customers 
        WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ?
        ORDER BY created_at DESC
      `,
        [search, search, search]
      );
    } else {
      rows = await dbAll(`
        SELECT * FROM customers 
        ORDER BY created_at DESC
      `);
    }

    const allHistory = await dbAll(`
      SELECT customer_id, type, created_at, purchase_amount 
      FROM stamp_history 
      ORDER BY created_at ASC
    `);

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
    const param = req.params.codeOrId.trim();
    const cleanParam = param.replace(/[\s\-()]/g, '');
    let customer;

    if (!isNaN(cleanParam) && cleanParam.length <= 6) {
      customer = await dbGet('SELECT * FROM customers WHERE id = ?', [Number(cleanParam)]);
    }
    if (!customer) {
      customer = await dbGet('SELECT * FROM customers WHERE customer_code = ?', [cleanParam.toUpperCase()]);
    }
    if (!customer) {
      customer = await dbGet(
        "SELECT * FROM customers WHERE phone = ? OR REPLACE(REPLACE(phone, ' ', ''), '-', '') = ?",
        [param, cleanParam]
      );
    }

    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const history = await dbAll(
      `
      SELECT * FROM stamp_history 
      WHERE customer_id = ? 
      ORDER BY created_at DESC 
      LIMIT 25
    `,
      [customer.id]
    );

    const redemptions = await dbAll(
      `
      SELECT * FROM reward_redemptions 
      WHERE customer_id = ? 
      ORDER BY redeemed_at DESC
    `,
      [customer.id]
    );

    let referrerName = null;
    if (customer.referred_by_code) {
      const ref = await dbGet('SELECT name FROM customers WHERE customer_code = ?', [customer.referred_by_code]);
      if (ref) referrerName = ref.name;
    }

    const refCountRow = await dbGet(
      'SELECT COUNT(*) as count FROM customers WHERE referred_by_code = ?',
      [customer.customer_code]
    );
    const totalReferredCount = Number(refCountRow?.count || 0);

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
    const param = req.params.codeOrId.trim();
    const cleanParam = param.replace(/[\s\-()]/g, '');
    let customer;

    if (!isNaN(cleanParam) && cleanParam.length <= 6) {
      customer = await dbGet('SELECT * FROM customers WHERE id = ?', [Number(cleanParam)]);
    }
    if (!customer) {
      customer = await dbGet('SELECT * FROM customers WHERE customer_code = ?', [cleanParam.toUpperCase()]);
    }
    if (!customer) {
      customer = await dbGet(
        "SELECT * FROM customers WHERE phone = ? OR REPLACE(REPLACE(phone, ' ', ''), '-', '') = ?",
        [param, cleanParam]
      );
    }

    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    if (!isGoogleWalletConfigured()) {
      return res.status(503).json({
        configured: false,
        error: 'Google Wallet aún no tiene configuradas sus credenciales de emisor en el servidor.'
      });
    }

    const settings = await getBusinessSettings();
    const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
    const saveUrl = createGoogleWalletSaveUrl(customer, settings, origin);
    res.json({ configured: true, saveUrl });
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

    const existing = await dbGet('SELECT * FROM customers WHERE phone = ?', [cleanPhone]);
    if (existing) {
      return res.status(409).json({
        error: 'Este número de teléfono ya está registrado',
        customer: existing
      });
    }

    const settings = await getBusinessSettings();
    const rewardsEnabled = settings.reward_invitations !== 0;
    const referralBonus = settings.referral_bonus || 2;

    let validReferralCode = null;
    let referrerCustomer = null;

    if (referred_by_code && referred_by_code.trim()) {
      const trimmedRef = referred_by_code.trim().toUpperCase();
      referrerCustomer = await dbGet('SELECT * FROM customers WHERE customer_code = ?', [trimmedRef]);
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
      const codeCheck = await dbGet('SELECT id FROM customers WHERE customer_code = ?', [newCode]);
      if (!codeCheck) break;
      attempts++;
    }

    const initialStamps = validReferralCode && rewardsEnabled ? referralBonus : 0;
    const bonusApplied = validReferralCode && rewardsEnabled ? 1 : 0;

    const info = await dbRun(
      `
      INSERT INTO customers (
        customer_code, name, phone, email, referred_by_code, referral_bonus_applied, current_stamps, total_stamps_earned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        newCode,
        cleanName,
        cleanPhone,
        email?.trim() || null,
        validReferralCode,
        bonusApplied,
        initialStamps,
        initialStamps
      ]
    );
    const newCustomer = await dbGet('SELECT * FROM customers WHERE id = ?', [info.lastInsertRowid]);

    if (validReferralCode && rewardsEnabled && referrerCustomer) {
      await dbRun(
        `
        INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
        VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
      `,
        [
          newCustomer.id,
          referralBonus,
          `¡Bienvenida! +${referralBonus} sellos de regalo por usar el código de ${referrerCustomer.name}.`
        ]
      );

      await dbRun(
        `
        UPDATE customers
        SET current_stamps = current_stamps + ?, total_stamps_earned = total_stamps_earned + ?
        WHERE id = ?
      `,
        [referralBonus, referralBonus, referrerCustomer.id]
      );

      await dbRun(
        `
        INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
        VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
      `,
        [
          referrerCustomer.id,
          referralBonus,
          `¡Premio por referido! ${cleanName} se registró con tu código en Kass moda y estilo.`
        ]
      );
    }

    res.status(201).json({
      ...newCustomer,
      referralBonusAwarded: initialStamps,
      referrer_name: referrerCustomer?.name || null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Registrar compra y agregar sellos (Admin protegido)
app.post('/api/customers/:id/stamp', requireAdminAuth, async (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const { stamps_to_add = 1, purchase_amount = 0, note = 'Compra en tienda' } = req.body;

    const customer = await dbGet('SELECT * FROM customers WHERE id = ?', [customerId]);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = await getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;
    const referralBonus = settings.referral_bonus || 2;

    let appliedReferralBonus = false;
    let referrerCustomer = null;
    let totalAddedToThisCustomer = Number(stamps_to_add);

    if (customer.referred_by_code && customer.referral_bonus_applied === 0) {
      referrerCustomer = await dbGet('SELECT * FROM customers WHERE customer_code = ?', [customer.referred_by_code]);
      if (referrerCustomer) {
        appliedReferralBonus = true;
        totalAddedToThisCustomer += referralBonus;

        const newReferrerStamps = referrerCustomer.current_stamps + referralBonus;
        const newReferrerTotal = referrerCustomer.total_stamps_earned + referralBonus;

        await dbRun(
          `
          UPDATE customers 
          SET current_stamps = ?, total_stamps_earned = ? 
          WHERE id = ?
        `,
          [newReferrerStamps, newReferrerTotal, referrerCustomer.id]
        );

        await dbRun(
          `
          INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
          VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
        `,
          [
            referrerCustomer.id,
            referralBonus,
            `¡Premio por referido! ${customer.name} realizó su primera compra en Kass moda y estilo.`
          ]
        );
      }
    }

    const newCurrentStamps = customer.current_stamps + totalAddedToThisCustomer;
    const newTotalStamps = customer.total_stamps_earned + totalAddedToThisCustomer;

    await dbRun(
      `
      UPDATE customers SET 
        current_stamps = ?, 
        total_stamps_earned = ?, 
        referral_bonus_applied = CASE WHEN ? = 1 THEN 1 ELSE referral_bonus_applied END
      WHERE id = ?
    `,
      [newCurrentStamps, newTotalStamps, appliedReferralBonus ? 1 : 0, customer.id]
    );

    await dbRun(
      `
      INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
      VALUES (?, ?, ?, ?, ?)
    `,
      [
        customer.id,
        appliedReferralBonus ? 'PURCHASE_WITH_REFERRAL' : 'PURCHASE',
        totalAddedToThisCustomer,
        appliedReferralBonus
          ? `${note} (+1 compra + 2 sellos de regalo por venir referido por ${referrerCustomer?.name})`
          : note,
        Number(purchase_amount) || 0
      ]
    );

    const updatedCustomer = await dbGet('SELECT * FROM customers WHERE id = ?', [customer.id]);

    res.json({
      success: true,
      customer: updatedCustomer,
      stampsAdded: totalAddedToThisCustomer,
      appliedReferralBonus,
      referrerAwarded: referrerCustomer
        ? {
            id: referrerCustomer.id,
            name: referrerCustomer.name,
            code: referrerCustomer.customer_code,
            stampsGiven: referralBonus
          }
        : null,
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

    const customer = await dbGet('SELECT * FROM customers WHERE id = ?', [customerId]);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = await getBusinessSettings();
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
    const completedCards = customer.cards_completed + 1;

    await dbRun(
      `
      UPDATE customers 
      SET current_stamps = ?, cards_completed = ? 
      WHERE id = ?
    `,
      [remainingStamps, completedCards, customer.id]
    );

    await dbRun(
      `
      INSERT INTO reward_redemptions (customer_id, reward_title, reward_type, details)
      VALUES (?, ?, ?, ?)
    `,
      [customer.id, reward_title, reward_type, details]
    );

    await dbRun(
      `
      INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
      VALUES (?, 'REWARD_REDEEM', ?, ?, 0)
    `,
      [customer.id, -stampsTarget, `Canje de premio: ${reward_title} ${details ? '(' + details + ')' : ''}`]
    );

    const updated = await dbGet('SELECT * FROM customers WHERE id = ?', [customer.id]);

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
    const settings = await getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : existing.phone;
    const nextStamps = current_stamps !== undefined ? Math.max(0, Number(current_stamps) || 0) : existing.current_stamps;

    if (!nextName || !nextPhone) {
      return res.status(400).json({ error: 'Nombre y teléfono son obligatorios.' });
    }

    await dbRun('UPDATE customers SET name = ?, phone = ?, current_stamps = ? WHERE id = ?', [
      nextName,
      nextPhone,
      nextStamps,
      id
    ]);

    const updated = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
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
    const settings = await getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = await dbGet('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    await dbRun('DELETE FROM stamp_history WHERE customer_id = ?', [id]);
    await dbRun('DELETE FROM reward_redemptions WHERE customer_id = ?', [id]);
    await dbRun('DELETE FROM customers WHERE id = ?', [id]);

    res.json({ success: true, message: `Cliente ${existing.name} eliminado.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Estadísticas generales para el panel (Admin protegido)
app.get('/api/stats', requireAdminAuth, async (req, res) => {
  try {
    const totalCustRow = await dbGet('SELECT COUNT(*) as count FROM customers');
    const totalStampsRow = await dbGet('SELECT COALESCE(SUM(total_stamps_earned), 0) as total FROM customers');
    const totalRedRow = await dbGet('SELECT COUNT(*) as count FROM reward_redemptions');
    const totalRefRow = await dbGet(
      'SELECT COUNT(*) as count FROM customers WHERE referred_by_code IS NOT NULL AND referral_bonus_applied = 1'
    );

    const totalCustomers = Number(totalCustRow?.count || 0);
    const totalStampsGiven = Number(totalStampsRow?.total || 0);
    const totalRedemptions = Number(totalRedRow?.count || 0);
    const totalReferrals = Number(totalRefRow?.count || 0);

    const settings = await getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;
    const readyRow = await dbGet('SELECT COUNT(*) as count FROM customers WHERE current_stamps >= ?', [stampsTarget]);
    const readyToRedeem = Number(readyRow?.count || 0);

    const allCustomers = await dbAll('SELECT * FROM customers');
    const allHistory = await dbAll(
      'SELECT customer_id, type, created_at, purchase_amount FROM stamp_history ORDER BY created_at ASC'
    );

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

    const recentActivity = await dbAll(`
      SELECT h.*, c.name as customer_name, c.customer_code 
      FROM stamp_history h
      JOIN customers c ON h.customer_id = c.id
      ORDER BY h.created_at DESC
      LIMIT 10
    `);

    res.json({
      totalCustomers,
      totalStampsGiven,
      totalRedemptions,
      totalReferrals,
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

// 10. Promociones y Notificaciones para clientas
app.get('/api/promotions', async (req, res) => {
  try {
    const rows = await dbAll(`
      SELECT * FROM promotions
      WHERE active = 1
      ORDER BY created_at DESC, id DESC
      LIMIT 10
    `);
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
    const info = await dbRun(
      `
      INSERT INTO promotions (title, message, image_url, active)
      VALUES (?, ?, ?, 1)
    `,
      [title.trim(), message.trim(), image_url || '']
    );
    const created = await dbGet('SELECT * FROM promotions WHERE id = ?', [info.lastInsertRowid]);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/promotions/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    await dbRun('DELETE FROM promotions WHERE id = ?', [id]);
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
