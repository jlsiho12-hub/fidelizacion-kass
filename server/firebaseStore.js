import crypto from 'node:crypto';
import fs from 'node:fs';
import { initializeApp, getApps, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

let firestoreDb = null;
let initPromise = null;

function parseServiceAccountFromEnv() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (raw) {
    try {
      if (raw.startsWith('{')) {
        return JSON.parse(raw);
      }
      const decoded = Buffer.from(raw, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch (err) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON no tiene un JSON válido: ' + err.message);
    }
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyRaw = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  if (projectId && clientEmail && privateKeyRaw) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKeyRaw.replace(/\\n/g, '\n')
    };
  }

  return null;
}

export function isFirebaseConfigured() {
  if ((process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()) return true;
  if (
    (process.env.FIREBASE_PROJECT_ID || '').trim() &&
    (process.env.FIREBASE_CLIENT_EMAIL || '').trim() &&
    (process.env.FIREBASE_PRIVATE_KEY || '').trim()
  ) {
    return true;
  }
  const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (credPath && fs.existsSync(credPath)) return true;
  return false;
}

function getDb() {
  if (firestoreDb) return firestoreDb;
  if (!getApps().length) {
    const sa = parseServiceAccountFromEnv();
    if (sa) {
      initializeApp({ credential: cert(sa) });
    } else {
      initializeApp({ credential: applicationDefault() });
    }
  }
  firestoreDb = getFirestore();
  try {
    firestoreDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Ya inicializado en este proceso
  }
  return firestoreDb;
}

export function nowSqlTimestamp() {
  return new Date().toISOString().replace('T', ' ').substring(0, 19);
}

const DEFAULT_REWARDS = [
  '20% de Descuento en tu próxima prenda',
  'Bono de $30.000 para tu compra',
  'Accesorio o Prenda de Regalo seleccionada',
  'Regalo Especial de Temporada Kass Moda'
];

const DEFAULT_TERMS =
  '1. Presenta tu tarjeta digital o código QR antes de pagar.\n' +
  '2. Recibes 1 sello por cada compra registrada.\n' +
  '3. Al compartir tu enlace o código con amigas/os, ambos reciben 2 sellos de regalo cuando realicen su primera compra.\n' +
  '4. Al completar 10 sellos puedes elegir tu recompensa en tienda.\n' +
  '5. Las recompensas no son acumulables con otras promociones.';

const DEFAULT_SETTINGS = {
  id: 1,
  name: 'Kass moda y estilo',
  slogan: 'Moda, elegancia y tendencia para ti',
  logo_url: '',
  banner_url: '',
  phone: '+57 300 000 0000',
  whatsapp: '+57 300 000 0000',
  instagram: '@kassmodayestilo',
  facebook: '',
  tiktok: '',
  address: 'Centro Comercial / Calle Principal',
  primary_color: '#121214',
  secondary_color: '#f59e0b',
  card_theme: 'elegance-rose',
  card_icon: 'gem',
  sticker_type: 'check',
  sticker_emoji: '👗',
  sticker_image_url: '',
  sticker_color: '#f59e0b',
  card_bg_color: '#121214',
  unmarked_stamp_style: 'dashed_star',
  card_pattern: 'silk',
  card_border_style: 'gold',
  card_bg_image: '',
  card_gradient_angle: 145,
  stamp_shape: 'circle',
  unmarked_stamp_bg: '#09090b',
  unmarked_stamp_border: 'rgba(255,255,255,0.15)',
  card_font: 'serif',
  card_border_glow: 'gold',
  custom_completion_message: '',
  program_name: 'Lleva un Premio Gratis',
  reward_description: '20% de Descuento en tu próxima prenda',
  how_it_works: 'Junta 10 sellos y reclama tu premio en tienda',
  reward_invitations: 1,
  max_invitations_month: 5,
  conditions: 'Por compras mayores a 10.000 pesos en tienda física',
  welcome_title: 'Bienvenida a Kass moda y estilo',
  welcome_subtitle: 'Moda de especialidad y tendencia. Descubre prendas exclusivas y acumula beneficios con cada visita.',
  welcome_btn_text: 'Entrar / Obtener mi tarjeta',
  register_title: 'Registra tu Tarjeta en 10 segundos',
  register_subtitle: 'Solo ingresa tu nombre y teléfono. Tu tarjeta quedará guardada en tu celular.',
  register_btn_text: '¡Listo! Ver mi tarjeta',
  stamps_target: 10,
  referral_bonus: 2,
  rewards_list: DEFAULT_REWARDS,
  terms: DEFAULT_TERMS,
  pin: '1234',
  pin_hash: '',
  auth_secret: '',
  admin_title: 'Admin V2 Pro',
  admin_logo_url: '',
  wallet_hero_url: ''
};

function normalizeSettings(raw = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...raw };
  if (typeof merged.rewards_list === 'string') {
    try {
      merged.rewards_list = JSON.parse(merged.rewards_list);
    } catch {
      merged.rewards_list = [...DEFAULT_REWARDS];
    }
  }
  if (!Array.isArray(merged.rewards_list)) {
    merged.rewards_list = [...DEFAULT_REWARDS];
  }
  return merged;
}

async function allocateSequenceId(collectionKey) {
  const db = getDb();
  const counterRef = db.collection('counters').doc('sequences');
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const data = snap.exists ? snap.data() : {};
    const nextId = Number(data[collectionKey] || 0) + 1;
    tx.set(counterRef, { ...data, [collectionKey]: nextId }, { merge: true });
    return nextId;
  });
}

async function initFirestore() {
  const db = getDb();
  const settingsRef = db.collection('business_settings').doc('main');
  const settingsSnap = await settingsRef.get();
  if (!settingsSnap.exists) {
    await settingsRef.set(DEFAULT_SETTINGS);
  }

  const counterRef = db.collection('counters').doc('sequences');
  const counterSnap = await counterRef.get();
  if (!counterSnap.exists) {
    await counterRef.set({
      customers: 0,
      stamp_history: 0,
      reward_redemptions: 0,
      promotions: 0
    });
  }
}

export function ensureReady() {
  if (!initPromise) {
    initPromise = initFirestore().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function getDatabaseHealth() {
  return {
    persistent: true,
    provider: 'firebase',
    label: 'Firebase Firestore (Nube)',
    warning: null
  };
}

const ASSET_FIELDS = new Set([
  'logo_url',
  'banner_url',
  'card_bg_image',
  'sticker_image_url',
  'admin_logo_url',
  'wallet_hero_url'
]);

export async function getBusinessSettings() {
  const db = getDb();
  const [snap, assetsSnap] = await Promise.all([
    db.collection('business_settings').doc('main').get(),
    db.collection('business_assets').get()
  ]);
  const base = snap.exists ? snap.data() : {};
  const assets = {};
  for (const doc of assetsSnap.docs) {
    const data = doc.data();
    if (ASSET_FIELDS.has(doc.id) && data && typeof data.value === 'string') {
      assets[doc.id] = data.value;
    }
  }
  return normalizeSettings({ ...base, ...assets });
}

export async function updateBusinessSettings(data = {}) {
  const db = getDb();
  const ref = db.collection('business_settings').doc('main');
  const patch = {};
  const assetWrites = [];

  const blockedKeys = new Set(['id', 'pin', 'pin_hash', 'auth_secret']);
  for (const [k, v] of Object.entries(data)) {
    if (blockedKeys.has(k) || v === undefined) continue;
    if (ASSET_FIELDS.has(k)) {
      const valStr = typeof v === 'string' ? v : '';
      // Guardar cada imagen en su propio documento en business_assets para no superar el límite de 1MB en main
      assetWrites.push(
        db.collection('business_assets').doc(k).set({ value: valStr, updated_at: nowSqlTimestamp() })
      );
      patch[k] = valStr.length <= 2048 ? valStr : '';
    } else if (k === 'rewards_list') {
      if (Array.isArray(v)) {
        patch.rewards_list = v;
      } else if (typeof v === 'string') {
        try {
          patch.rewards_list = JSON.parse(v);
        } catch {
          patch.rewards_list = v;
        }
      }
    } else {
      patch[k] = v;
    }
  }

  if (Object.keys(patch).length > 0) {
    await ref.set(patch, { merge: true });
  }
  if (assetWrites.length > 0) {
    await Promise.all(assetWrites);
  }
  return getBusinessSettings();
}

export async function getAuthSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const db = getDb();
  const ref = db.collection('business_settings').doc('main');
  const snap = await ref.get();
  const existing = snap.exists ? snap.data()?.auth_secret : '';
  if (existing) return existing;
  const generated = crypto.randomBytes(32).toString('hex');
  await ref.set({ auth_secret: generated }, { merge: true });
  return generated;
}

export async function updateAdminPinHash(newHash) {
  const db = getDb();
  await db.collection('business_settings').doc('main').set(
    { pin_hash: newHash, pin: '' },
    { merge: true }
  );
}

export async function listCustomers(query = '') {
  const db = getDb();
  const snap = await db.collection('customers').get();
  const q = String(query || '').trim().toLowerCase();
  const list = snap.docs
    .map((d) => d.data())
    .filter((c) => {
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.customer_code || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return list;
}

export async function findCustomerByCodeOrId(codeOrId) {
  const db = getDb();
  const param = String(codeOrId || '').trim();
  const cleanParam = param.replace(/[\s\-()]/g, '');

  if (!isNaN(cleanParam) && cleanParam.length > 0 && cleanParam.length <= 6) {
    const byIdSnap = await db.collection('customers').doc(String(Number(cleanParam))).get();
    if (byIdSnap.exists) return byIdSnap.data();
  }

  const byCodeSnap = await db
    .collection('customers')
    .where('customer_code', '==', cleanParam.toUpperCase())
    .limit(1)
    .get();
  if (!byCodeSnap.empty) return byCodeSnap.docs[0].data();

  const allSnap = await db.collection('customers').get();
  for (const doc of allSnap.docs) {
    const c = doc.data();
    const cPhone = String(c.phone || '');
    const cleanCPhone = cPhone.replace(/[\s\-()]/g, '');
    if (cPhone === param || cleanCPhone === cleanParam) {
      return c;
    }
  }
  return null;
}

export async function findCustomerByPhone(cleanPhone) {
  const db = getDb();
  const snap = await db.collection('customers').where('phone', '==', cleanPhone).limit(1).get();
  return snap.empty ? null : snap.docs[0].data();
}

export async function findCustomerByCode(code) {
  const db = getDb();
  const snap = await db
    .collection('customers')
    .where('customer_code', '==', String(code || '').trim().toUpperCase())
    .limit(1)
    .get();
  return snap.empty ? null : snap.docs[0].data();
}

export async function findCustomerById(id) {
  const db = getDb();
  const snap = await db.collection('customers').doc(String(Number(id))).get();
  return snap.exists ? snap.data() : null;
}

export async function createCustomer(fields) {
  const db = getDb();
  const id = await allocateSequenceId('customers');
  const doc = {
    id,
    customer_code: fields.customer_code,
    name: fields.name,
    phone: fields.phone,
    email: fields.email ?? null,
    current_stamps: Number(fields.current_stamps || 0),
    total_stamps_earned: Number(fields.total_stamps_earned || 0),
    cards_completed: Number(fields.cards_completed || 0),
    referred_by_code: fields.referred_by_code ?? null,
    referral_bonus_applied: Number(fields.referral_bonus_applied || 0),
    created_at: fields.created_at || nowSqlTimestamp()
  };
  await db.collection('customers').doc(String(id)).set(doc);
  return doc;
}

export async function updateCustomer(id, fields) {
  const db = getDb();
  const ref = db.collection('customers').doc(String(Number(id)));
  const cleanPatch = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) cleanPatch[k] = v;
  }
  if (Object.keys(cleanPatch).length > 0) {
    await ref.set(cleanPatch, { merge: true });
  }
  const snap = await ref.get();
  return snap.exists ? snap.data() : null;
}

async function deleteQueryDocsInBatches(snap) {
  if (snap.empty) return;
  const db = getDb();
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + 400)) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
}

export async function deleteCustomerCascade(id) {
  const db = getDb();
  const numId = Number(id);
  const [histSnap, redSnap] = await Promise.all([
    db.collection('stamp_history').where('customer_id', '==', numId).get(),
    db.collection('reward_redemptions').where('customer_id', '==', numId).get()
  ]);
  await deleteQueryDocsInBatches(histSnap);
  await deleteQueryDocsInBatches(redSnap);
  await db.collection('customers').doc(String(numId)).delete();
}

export async function addStampHistory(fields) {
  const db = getDb();
  const id = await allocateSequenceId('stamp_history');
  const doc = {
    id,
    customer_id: Number(fields.customer_id),
    type: fields.type || 'PURCHASE',
    stamps_added: Number(fields.stamps_added || 0),
    note: fields.note || '',
    purchase_amount: Number(fields.purchase_amount || 0),
    created_at: fields.created_at || nowSqlTimestamp()
  };
  await db.collection('stamp_history').doc(String(id)).set(doc);
  return doc;
}

export async function getCustomerHistory(customerId, limit = 25) {
  const db = getDb();
  const snap = await db
    .collection('stamp_history')
    .where('customer_id', '==', Number(customerId))
    .get();
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id)
    .slice(0, limit);
}

export async function getAllStampHistory() {
  const db = getDb();
  const snap = await db.collection('stamp_history').get();
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id - b.id);
}

export async function addRewardRedemption(fields) {
  const db = getDb();
  const id = await allocateSequenceId('reward_redemptions');
  const doc = {
    id,
    customer_id: Number(fields.customer_id),
    reward_title: fields.reward_title,
    reward_type: fields.reward_type || 'DISCOUNT',
    details: fields.details || '',
    redeemed_at: fields.redeemed_at || nowSqlTimestamp()
  };
  await db.collection('reward_redemptions').doc(String(id)).set(doc);
  return doc;
}

export async function getCustomerRedemptions(customerId) {
  const db = getDb();
  const snap = await db
    .collection('reward_redemptions')
    .where('customer_id', '==', Number(customerId))
    .get();
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.redeemed_at || '').localeCompare(String(a.redeemed_at || '')) || b.id - a.id);
}

export async function getAllRewardRedemptions() {
  const db = getDb();
  const snap = await db.collection('reward_redemptions').get();
  return snap.docs.map((d) => d.data()).sort((a, b) => a.id - b.id);
}

export async function countReferredByCode(customerCode) {
  const db = getDb();
  const snap = await db
    .collection('customers')
    .where('referred_by_code', '==', customerCode)
    .get();
  return snap.size;
}

export async function listActivePromotions(limit = 10) {
  const db = getDb();
  const snap = await db.collection('promotions').where('active', '==', 1).get();
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => {
      const cmp = String(b.created_at || '').localeCompare(String(a.created_at || ''));
      return cmp !== 0 ? cmp : Number(b.id || 0) - Number(a.id || 0);
    })
    .slice(0, limit);
}

export async function createPromotion({ title, message, image_url = '' }) {
  const db = getDb();
  const id = await allocateSequenceId('promotions');
  const doc = {
    id,
    title: String(title).trim(),
    message: String(message).trim(),
    image_url: image_url || '',
    active: 1,
    created_at: nowSqlTimestamp()
  };
  await db.collection('promotions').doc(String(id)).set(doc);
  return doc;
}

export async function deletePromotion(id) {
  const db = getDb();
  await db.collection('promotions').doc(String(Number(id))).delete();
}

export async function getDbCounts() {
  const db = getDb();
  const [cSnap, hSnap, rSnap, pSnap] = await Promise.all([
    db.collection('customers').get(),
    db.collection('stamp_history').get(),
    db.collection('reward_redemptions').get(),
    db.collection('promotions').get()
  ]);
  return {
    customers: cSnap.size,
    stamp_history: hSnap.size,
    reward_redemptions: rSnap.size,
    promotions: pSnap.size
  };
}

export async function exportFullBackup() {
  const db = getDb();
  const settings = await getBusinessSettings();
  const { pin, pin_hash, auth_secret, ...publicSettings } = settings || {};
  const [cSnap, hSnap, rSnap, pSnap] = await Promise.all([
    db.collection('customers').get(),
    db.collection('stamp_history').get(),
    db.collection('reward_redemptions').get(),
    db.collection('promotions').get()
  ]);
  const sortById = (snap) => snap.docs.map((d) => d.data()).sort((a, b) => Number(a.id) - Number(b.id));
  return {
    business_settings: publicSettings,
    customers: sortById(cSnap),
    stamp_history: sortById(hSnap),
    reward_redemptions: sortById(rSnap),
    promotions: sortById(pSnap)
  };
}

export async function restoreFullBackup(backup = {}) {
  const db = getDb();
  if (backup.business_settings && typeof backup.business_settings === 'object') {
    await updateBusinessSettings(backup.business_settings);
  }

  const upsertCollection = async (name, items, mapFn) => {
    const list = Array.isArray(items) ? items : [];
    let maxId = 0;
    for (let i = 0; i < list.length; i += 400) {
      const batch = db.batch();
      for (const raw of list.slice(i, i + 400)) {
        const doc = mapFn(raw);
        const numId = Number(doc.id);
        if (numId > maxId) maxId = numId;
        batch.set(db.collection(name).doc(String(numId)), doc, { merge: true });
      }
      await batch.commit();
    }
    return { count: list.length, maxId };
  };

  const cRes = await upsertCollection('customers', backup.customers, (c) => ({
    id: Number(c.id),
    customer_code: c.customer_code,
    name: c.name,
    phone: c.phone,
    email: c.email ?? null,
    current_stamps: Number(c.current_stamps || 0),
    total_stamps_earned: Number(c.total_stamps_earned || 0),
    cards_completed: Number(c.cards_completed || 0),
    referred_by_code: c.referred_by_code ?? null,
    referral_bonus_applied: Number(c.referral_bonus_applied || 0),
    created_at: c.created_at || nowSqlTimestamp()
  }));

  const hRes = await upsertCollection('stamp_history', backup.stamp_history, (h) => ({
    id: Number(h.id),
    customer_id: Number(h.customer_id),
    type: h.type || 'PURCHASE',
    stamps_added: Number(h.stamps_added || 0),
    note: h.note ?? '',
    purchase_amount: Number(h.purchase_amount || 0),
    created_at: h.created_at || nowSqlTimestamp()
  }));

  const rRes = await upsertCollection('reward_redemptions', backup.reward_redemptions, (r) => ({
    id: Number(r.id),
    customer_id: Number(r.customer_id),
    reward_title: r.reward_title,
    reward_type: r.reward_type ?? 'DISCOUNT',
    details: r.details ?? '',
    redeemed_at: r.redeemed_at || nowSqlTimestamp()
  }));

  const pRes = await upsertCollection('promotions', backup.promotions, (p) => ({
    id: Number(p.id),
    title: p.title,
    message: p.message,
    image_url: p.image_url ?? '',
    active: p.active !== undefined ? Number(p.active) : 1,
    created_at: p.created_at || nowSqlTimestamp()
  }));

  const counterRef = db.collection('counters').doc('sequences');
  const counterSnap = await counterRef.get();
  const prev = counterSnap.exists ? counterSnap.data() : {};
  await counterRef.set(
    {
      customers: Math.max(Number(prev.customers || 0), cRes.maxId),
      stamp_history: Math.max(Number(prev.stamp_history || 0), hRes.maxId),
      reward_redemptions: Math.max(Number(prev.reward_redemptions || 0), rRes.maxId),
      promotions: Math.max(Number(prev.promotions || 0), pRes.maxId)
    },
    { merge: true }
  );

  return {
    customers: cRes.count,
    stamp_history: hRes.count,
    reward_redemptions: rRes.count,
    promotions: pRes.count
  };
}
