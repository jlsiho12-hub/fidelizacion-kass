import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDB, getBusinessSettings, updateBusinessSettings } from './db.js';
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

// Inicializar BD y datos demostrativos
initDB();
seedDemoDataIfNeeded();

// ==================== SEGURIDAD Y AUTENTICACIÓN ADMIN ====================

function getAuthSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const row = db.prepare('SELECT auth_secret FROM business_settings WHERE id = 1').get();
  if (row?.auth_secret) return row.auth_secret;
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('UPDATE business_settings SET auth_secret = ? WHERE id = 1').run(generated);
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

function createAdminToken() {
  const payload = Buffer.from(JSON.stringify({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 12 // 12 horas
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', getAuthSecret()).update(payload).digest('base64url');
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
    cookieHeader.split(';').map(c => {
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

function requireAdminAuth(req, res, next) {
  const token = extractAdminToken(req);
  if (!verifyAdminToken(token)) {
    return res.status(401).json({ error: 'Acceso denegado. Inicia sesión como administrador.' });
  }
  next();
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

// Generar código numérico único de 4 dígitos (estilo Imagen 2 y 5: ej. 0197 o 1937)
function generateCustomerCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

// ==================== ENDPOINTS ====================

// 1. Obtener configuración pública del negocio y tarjeta
app.get('/api/settings', (req, res) => {
  try {
    const settings = getBusinessSettings();
    const { pin, pin_hash, auth_secret, ...publicSettings } = settings;
    res.json(publicSettings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Verificar sesión activa de administrador
app.get('/api/admin/session', (req, res) => {
  const token = extractAdminToken(req);
  if (verifyAdminToken(token)) {
    return res.json({ authenticated: true });
  }
  return res.status(401).json({ authenticated: false });
});

// 2b. Login administrativo (PIN/Contraseña) con cookie HttpOnly y rate limiting
function handleAdminLogin(req, res) {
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
    const settings = getBusinessSettings();
    if (verifyStoredPin(pin, settings)) {
      loginAttempts.delete(ip);
      const token = createAdminToken();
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
app.post('/api/admin/change-pin', requireAdminAuth, (req, res) => {
  try {
    const { currentPin, newPin } = req.body;
    if (!newPin || String(newPin).trim().length < 4) {
      return res.status(400).json({ error: 'El nuevo PIN debe tener al menos 4 caracteres.' });
    }
    const settings = getBusinessSettings();
    if (!verifyStoredPin(currentPin, settings)) {
      return res.status(401).json({ error: 'El PIN actual es incorrecto.' });
    }
    const newHash = hashPin(String(newPin).trim());
    db.prepare('UPDATE business_settings SET pin_hash = ?, pin = ? WHERE id = 1').run(newHash, '');
    res.json({ success: true, message: 'PIN actualizado con seguridad.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Actualizar configuración (Admin protegido)
app.put('/api/settings', requireAdminAuth, (req, res) => {
  try {
    const updated = updateBusinessSettings(req.body);
    const { pin, pin_hash, auth_secret, ...publicSettings } = updated;
    res.json(publicSettings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Listar clientes (Admin protegido)
app.get('/api/customers', requireAdminAuth, (req, res) => {
  try {
    const query = req.query.q?.trim() || '';
    let rows;
    if (query) {
      const search = `%${query}%`;
      rows = db.prepare(`
        SELECT * FROM customers 
        WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ?
        ORDER BY created_at DESC
      `).all(search, search, search);
    } else {
      rows = db.prepare(`
        SELECT * FROM customers 
        ORDER BY created_at DESC
      `).all();
    }

    // Obtener historial completo de sellos para calcular el ritmo dinámico de visitas
    const allHistory = db.prepare(`
      SELECT customer_id, type, created_at, purchase_amount 
      FROM stamp_history 
      ORDER BY created_at ASC
    `).all();

    const historyByCust = {};
    for (const h of allHistory) {
      if (!historyByCust[h.customer_id]) historyByCust[h.customer_id] = [];
      historyByCust[h.customer_id].push(h);
    }

    const customersWithSegment = rows.map(c => {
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
app.get('/api/customers/:codeOrId', (req, res) => {
  try {
    const param = req.params.codeOrId.trim();
    const cleanParam = param.replace(/[\s\-()]/g, '');
    let customer;

    if (!isNaN(cleanParam) && cleanParam.length <= 6) {
      customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(cleanParam));
    }
    if (!customer) {
      customer = db.prepare('SELECT * FROM customers WHERE customer_code = ?').get(cleanParam.toUpperCase());
    }
    if (!customer) {
      // Intentar por teléfono limpio o exacto
      customer = db.prepare('SELECT * FROM customers WHERE phone = ? OR REPLACE(REPLACE(phone, " ", ""), "-", "") = ?').get(param, cleanParam);
    }

    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    // Obtener historial de sellos
    const history = db.prepare(`
      SELECT * FROM stamp_history 
      WHERE customer_id = ? 
      ORDER BY created_at DESC 
      LIMIT 25
    `).all(customer.id);

    // Obtener recompensas canjeadas
    const redemptions = db.prepare(`
      SELECT * FROM reward_redemptions 
      WHERE customer_id = ? 
      ORDER BY redeemed_at DESC
    `).all(customer.id);

    // Si tiene referente, obtener el nombre del referente
    let referrerName = null;
    if (customer.referred_by_code) {
      const ref = db.prepare('SELECT name FROM customers WHERE customer_code = ?').get(customer.referred_by_code);
      if (ref) referrerName = ref.name;
    }

    // Contar cuántos clientes ha referido exitosamente este cliente
    const totalReferredCount = db.prepare(`
      SELECT COUNT(*) as count FROM customers WHERE referred_by_code = ?
    `).get(customer.customer_code).count;

    // Calcular segmento dinámico de retención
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
app.get('/api/customers/:codeOrId/google-wallet', (req, res) => {
  try {
    const param = req.params.codeOrId.trim();
    const cleanParam = param.replace(/[\s\-()]/g, '');
    let customer;

    if (!isNaN(cleanParam) && cleanParam.length <= 6) {
      customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(cleanParam));
    }
    if (!customer) {
      customer = db.prepare('SELECT * FROM customers WHERE customer_code = ?').get(cleanParam.toUpperCase());
    }
    if (!customer) {
      customer = db.prepare('SELECT * FROM customers WHERE phone = ? OR REPLACE(REPLACE(phone, " ", ""), "-", "") = ?').get(param, cleanParam);
    }

    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    if (!isGoogleWalletConfigured()) {
      return res.json({
        configured: false,
        customerCode: customer.customer_code,
        message: 'Faltan las credenciales de Google Wallet (GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLIENT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY) en el servidor.'
      });
    }

    const settings = getBusinessSettings();
    const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
    const saveUrl = createGoogleWalletSaveUrl({ customer, settings, origin });

    res.json({
      configured: true,
      customerCode: customer.customer_code,
      saveUrl
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 6. Registrar un nuevo cliente
app.post('/api/customers', (req, res) => {
  try {
    const { name, phone, email, referred_by_code } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'El nombre y el teléfono son obligatorios' });
    }

    const cleanPhone = phone.trim().replace(/\s+/g, '');
    const cleanName = name.trim();

    // Validar si el teléfono ya existe
    const existing = db.prepare('SELECT * FROM customers WHERE phone = ?').get(cleanPhone);
    if (existing) {
      return res.status(409).json({ 
        error: 'Este número de teléfono ya está registrado', 
        customer: existing 
      });
    }

    const settings = getBusinessSettings();
    const rewardsEnabled = settings.reward_invitations !== 0;
    const referralBonus = settings.referral_bonus || 2;

    let validReferralCode = null;
    let referrerCustomer = null;

    if (referred_by_code && referred_by_code.trim()) {
      const trimmedRef = referred_by_code.trim().toUpperCase();
      referrerCustomer = db.prepare('SELECT * FROM customers WHERE customer_code = ?').get(trimmedRef);
      if (!referrerCustomer) {
        return res.status(400).json({
          error: `El código de invitación "${trimmedRef}" no existe. Verifica los 4 dígitos o déjalo vacío.`
        });
      }
      validReferralCode = referrerCustomer.customer_code;
    }

    // Generar código único asegurando que no colisione
    let newCode;
    let attempts = 0;
    while (attempts < 10) {
      newCode = generateCustomerCode();
      const codeCheck = db.prepare('SELECT id FROM customers WHERE customer_code = ?').get(newCode);
      if (!codeCheck) break;
      attempts++;
    }

    // Otorgar los 2 sellos inmediatamente al registrarse con código de invitación válido
    const initialStamps = (validReferralCode && rewardsEnabled) ? referralBonus : 0;
    const bonusApplied = (validReferralCode && rewardsEnabled) ? 1 : 0;

    const stmt = db.prepare(`
      INSERT INTO customers (
        customer_code, name, phone, email, referred_by_code, referral_bonus_applied, current_stamps, total_stamps_earned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const info = stmt.run(
      newCode,
      cleanName,
      cleanPhone,
      email?.trim() || null,
      validReferralCode,
      bonusApplied,
      initialStamps,
      initialStamps
    );
    const newCustomer = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);

    // Registrar en historial y sumar los 2 sellos también a quien invitó
    if (validReferralCode && rewardsEnabled && referrerCustomer) {
      db.prepare(`
        INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
        VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
      `).run(
        newCustomer.id,
        referralBonus,
        `¡Bienvenida! +${referralBonus} sellos de regalo por usar el código de ${referrerCustomer.name}.`
      );

      db.prepare(`
        UPDATE customers
        SET current_stamps = current_stamps + ?, total_stamps_earned = total_stamps_earned + ?
        WHERE id = ?
      `).run(referralBonus, referralBonus, referrerCustomer.id);

      db.prepare(`
        INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
        VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
      `).run(
        referrerCustomer.id,
        referralBonus,
        `¡Premio por referido! ${cleanName} se registró con tu código en Kass moda y estilo.`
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
app.post('/api/customers/:id/stamp', requireAdminAuth, (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const { stamps_to_add = 1, purchase_amount = 0, note = 'Compra en tienda' } = req.body;

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;
    const referralBonus = settings.referral_bonus || 2;

    let appliedReferralBonus = false;
    let referrerCustomer = null;
    let totalAddedToThisCustomer = Number(stamps_to_add);

    // REGLA CLAVE:
    // Si este cliente fue referido por alguien y es su PRIMERA compra (referral_bonus_applied == 0)
    if (customer.referred_by_code && customer.referral_bonus_applied === 0) {
      referrerCustomer = db.prepare('SELECT * FROM customers WHERE customer_code = ?').get(customer.referred_by_code);
      if (referrerCustomer) {
        appliedReferralBonus = true;
        // Bonificación para el nuevo cliente
        totalAddedToThisCustomer += referralBonus;

        // Bonificación de 2 sellos para el REFERENTE
        const newReferrerStamps = referrerCustomer.current_stamps + referralBonus;
        const newReferrerTotal = referrerCustomer.total_stamps_earned + referralBonus;

        db.prepare(`
          UPDATE customers 
          SET current_stamps = ?, total_stamps_earned = ? 
          WHERE id = ?
        `).run(newReferrerStamps, newReferrerTotal, referrerCustomer.id);

        // Registrar en historial del referente
        db.prepare(`
          INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
          VALUES (?, 'REFERRAL_BONUS', ?, ?, 0)
        `).run(
          referrerCustomer.id, 
          referralBonus, 
          `¡Premio por referido! ${customer.name} realizó su primera compra en Kass moda y estilo.`
        );
      }
    }

    // Actualizar cliente actual
    const newCurrentStamps = customer.current_stamps + totalAddedToThisCustomer;
    const newTotalStamps = customer.total_stamps_earned + totalAddedToThisCustomer;

    db.prepare(`
      UPDATE customers SET 
        current_stamps = ?, 
        total_stamps_earned = ?, 
        referral_bonus_applied = CASE WHEN ? = 1 THEN 1 ELSE referral_bonus_applied END
      WHERE id = ?
    `).run(newCurrentStamps, newTotalStamps, appliedReferralBonus ? 1 : 0, customer.id);

    // Registrar en el historial de este cliente
    db.prepare(`
      INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      customer.id, 
      appliedReferralBonus ? 'PURCHASE_WITH_REFERRAL' : 'PURCHASE', 
      totalAddedToThisCustomer, 
      appliedReferralBonus 
        ? `${note} (+1 compra + 2 sellos de regalo por venir referido por ${referrerCustomer?.name})`
        : note,
      Number(purchase_amount) || 0
    );

    const updatedCustomer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer.id);

    res.json({
      success: true,
      customer: updatedCustomer,
      stampsAdded: totalAddedToThisCustomer,
      appliedReferralBonus,
      referrerAwarded: referrerCustomer ? {
        id: referrerCustomer.id,
        name: referrerCustomer.name,
        code: referrerCustomer.customer_code,
        stampsGiven: referralBonus
      } : null,
      reachedTarget: updatedCustomer.current_stamps >= stampsTarget
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Canjear recompensa (Admin protegido)
app.post('/api/customers/:id/redeem', requireAdminAuth, (req, res) => {
  try {
    const customerId = Number(req.params.id);
    const { reward_title, reward_type = 'DISCOUNT', details = '' } = req.body;

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const settings = getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;

    if (customer.current_stamps < stampsTarget) {
      return res.status(400).json({ 
        error: `El cliente solo tiene ${customer.current_stamps} sellos. Necesita al menos ${stampsTarget} para canjear un premio.` 
      });
    }

    if (!reward_title) {
      return res.status(400).json({ error: 'Debes seleccionar o especificar el premio a otorgar.' });
    }

    // Descontar los 10 sellos y sumar tarjeta completada
    const remainingStamps = customer.current_stamps - stampsTarget;
    const completedCards = customer.cards_completed + 1;

    db.prepare(`
      UPDATE customers 
      SET current_stamps = ?, cards_completed = ? 
      WHERE id = ?
    `).run(remainingStamps, completedCards, customer.id);

    // Registrar en tabla de redemptions
    const redemptionStmt = db.prepare(`
      INSERT INTO reward_redemptions (customer_id, reward_title, reward_type, details)
      VALUES (?, ?, ?, ?)
    `);
    redemptionStmt.run(customer.id, reward_title, reward_type, details);

    // Registrar en historial de sellos
    db.prepare(`
      INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
      VALUES (?, 'REWARD_REDEEM', ?, ?, 0)
    `).run(
      customer.id, 
      -stampsTarget, 
      `Canje de premio: ${reward_title} ${details ? '(' + details + ')' : ''}`
    );

    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer.id);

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
app.put('/api/customers/:id', requireAdminAuth, (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, current_stamps, pin } = req.body || {};
    const settings = getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    const nextPhone = phone !== undefined ? String(phone).trim() : existing.phone;
    const nextStamps = current_stamps !== undefined ? Math.max(0, Number(current_stamps) || 0) : existing.current_stamps;

    if (!nextName || !nextPhone) {
      return res.status(400).json({ error: 'Nombre y teléfono son obligatorios.' });
    }

    db.prepare('UPDATE customers SET name = ?, phone = ?, current_stamps = ? WHERE id = ?')
      .run(nextName, nextPhone, nextStamps, id);

    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json({ success: true, customer: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8c. Eliminar cliente permanentemente (requiere sesión admin + código de ingreso/PIN)
app.delete('/api/customers/:id', requireAdminAuth, (req, res) => {
  try {
    const { id } = req.params;
    const pin = req.body?.pin || req.headers['x-admin-pin'];
    const settings = getBusinessSettings();

    if (!pin || !verifyStoredPin(String(pin).trim(), settings)) {
      return res.status(401).json({ error: 'Código de ingreso (PIN) incorrecto.' });
    }

    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }

    db.prepare('DELETE FROM stamp_history WHERE customer_id = ?').run(id);
    db.prepare('DELETE FROM reward_redemptions WHERE customer_id = ?').run(id);
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);

    res.json({ success: true, message: `Cliente ${existing.name} eliminado.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Estadísticas generales para el panel (Admin protegido)
app.get('/api/stats', requireAdminAuth, (req, res) => {
  try {
    const totalCustomers = db.prepare('SELECT COUNT(*) as count FROM customers').get().count;
    const totalStampsGiven = db.prepare('SELECT COALESCE(SUM(total_stamps_earned), 0) as total FROM customers').get().total;
    const totalRedemptions = db.prepare('SELECT COUNT(*) as count FROM reward_redemptions').get().count;
    const totalReferrals = db.prepare('SELECT COUNT(*) as count FROM customers WHERE referred_by_code IS NOT NULL AND referral_bonus_applied = 1').get().count;
    
    // Clientes con tarjeta lista para canjear (>= 10)
    const settings = getBusinessSettings();
    const stampsTarget = settings.stamps_target || 10;
    const readyToRedeem = db.prepare('SELECT COUNT(*) as count FROM customers WHERE current_stamps >= ?').get(stampsTarget).count;

    // Obtener todos los clientes y su historial para el análisis de ritmo de visitas
    const allCustomers = db.prepare('SELECT * FROM customers').all();
    const allHistory = db.prepare('SELECT customer_id, type, created_at, purchase_amount FROM stamp_history ORDER BY created_at ASC').all();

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

    allCustomers.forEach(c => {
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

    // Mapa de calor y detección de hora y día pico de compras
    const heatmapAnalytics = calculateHeatmapAndPeak(allHistory);

    // Últimas actividades
    const recentActivity = db.prepare(`
      SELECT h.*, c.name as customer_name, c.customer_code 
      FROM stamp_history h
      JOIN customers c ON h.customer_id = c.id
      ORDER BY h.created_at DESC
      LIMIT 10
    `).all();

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
app.get('/api/promotions', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT * FROM promotions
      WHERE active = 1
      ORDER BY created_at DESC, id DESC
      LIMIT 10
    `).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/promotions', requireAdminAuth, (req, res) => {
  try {
    const { title, message, image_url = '' } = req.body;
    if (!title?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'El título y el mensaje de la promoción son obligatorios.' });
    }
    const info = db.prepare(`
      INSERT INTO promotions (title, message, image_url, active)
      VALUES (?, ?, ?, 1)
    `).run(title.trim(), message.trim(), image_url || '');
    const created = db.prepare('SELECT * FROM promotions WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/promotions/:id', requireAdminAuth, (req, res) => {
  try {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM promotions WHERE id = ?').run(id);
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
