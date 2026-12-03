import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoAuthToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
const useTurso = Boolean(tursoUrl);
const isVercel = Boolean(process.env.VERCEL);

let tursoClient = null;
let localDb = null;
let initPromise = null;

function sanitizeParams(params = []) {
  return params.map((v) => (v === undefined ? null : v));
}

async function getDriver() {
  if (useTurso) {
    if (!tursoClient) {
      const { createClient } = await import('@libsql/client/web');
      tursoClient = createClient({
        url: tursoUrl,
        authToken: tursoAuthToken || undefined
      });
    }
    return { type: 'turso', client: tursoClient };
  }

  if (!localDb) {
    const { DatabaseSync } = await import('node:sqlite');
    const dbPath = isVercel
      ? path.join('/tmp', 'fidelizacion.db')
      : path.join(__dirname, 'fidelizacion.db');

    localDb = new DatabaseSync(dbPath);
    if (!isVercel) {
      localDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    } else {
      localDb.exec('PRAGMA foreign_keys = ON;');
    }
  }
  return { type: 'sqlite', client: localDb };
}

export async function dbGet(sql, params = []) {
  const args = sanitizeParams(params);
  const driver = await getDriver();
  if (driver.type === 'turso') {
    const res = await driver.client.execute({ sql, args });
    return res.rows[0] ? { ...res.rows[0] } : undefined;
  }
  const row = driver.client.prepare(sql).get(...args);
  return row ? { ...row } : undefined;
}

export async function dbAll(sql, params = []) {
  const args = sanitizeParams(params);
  const driver = await getDriver();
  if (driver.type === 'turso') {
    const res = await driver.client.execute({ sql, args });
    return res.rows.map((r) => ({ ...r }));
  }
  return driver.client.prepare(sql).all(...args).map((r) => ({ ...r }));
}

export async function dbRun(sql, params = []) {
  const args = sanitizeParams(params);
  const driver = await getDriver();
  if (driver.type === 'turso') {
    const res = await driver.client.execute({ sql, args });
    return {
      lastInsertRowid: Number(res.lastInsertRowid || 0),
      changes: Number(res.rowsAffected ?? 0)
    };
  }
  const info = driver.client.prepare(sql).run(...args);
  return {
    lastInsertRowid: Number(info.lastInsertRowid || 0),
    changes: Number(info.changes ?? 0)
  };
}

export async function dbExec(sql) {
  const driver = await getDriver();
  if (driver.type === 'turso') {
    await driver.client.executeMultiple(sql);
    return;
  }
  driver.client.exec(sql);
}

export function getDatabaseHealth() {
  if (useTurso) {
    return {
      persistent: true,
      provider: 'turso',
      label: 'Turso Cloud (Persistente)',
      warning: null
    };
  }
  if (!isVercel) {
    return {
      persistent: true,
      provider: 'local-sqlite',
      label: 'SQLite Local (Archivo)',
      warning: null
    };
  }
  return {
    persistent: false,
    provider: 'vercel-ephemeral-tmp',
    label: 'Temporal Vercel (/tmp)',
    warning:
      'Base de datos en modo temporal (/tmp). Configura FIREBASE_SERVICE_ACCOUNT_JSON en Vercel para activar Firebase Firestore y evitar pérdida de datos.'
  };
}

// Inicializar tablas, índices y migraciones
export async function initDB() {
  await dbExec(`
    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      slogan TEXT,
      logo_url TEXT,
      phone TEXT,
      whatsapp TEXT,
      instagram TEXT,
      address TEXT,
      primary_color TEXT DEFAULT '#831843',
      secondary_color TEXT DEFAULT '#ec4899',
      card_theme TEXT DEFAULT 'elegance-rose',
      card_icon TEXT DEFAULT 'gem',
      sticker_type TEXT DEFAULT 'emoji',
      sticker_emoji TEXT DEFAULT '👗',
      sticker_image_url TEXT DEFAULT '',
      sticker_color TEXT DEFAULT '#db2777',
      card_pattern TEXT DEFAULT 'silk',
      card_border_style TEXT DEFAULT 'gold',
      stamps_target INTEGER DEFAULT 10,
      referral_bonus INTEGER DEFAULT 2,
      rewards_list TEXT,
      terms TEXT,
      pin TEXT DEFAULT '1234'
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      email TEXT,
      current_stamps INTEGER DEFAULT 0,
      total_stamps_earned INTEGER DEFAULT 0,
      cards_completed INTEGER DEFAULT 0,
      referred_by_code TEXT,
      referral_bonus_applied INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stamp_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      stamps_added INTEGER NOT NULL,
      note TEXT,
      purchase_amount REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    CREATE TABLE IF NOT EXISTS reward_redemptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      reward_title TEXT NOT NULL,
      reward_type TEXT,
      details TEXT,
      redeemed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    CREATE TABLE IF NOT EXISTS promotions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_customers_code ON customers(customer_code);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_stamp_history_cust ON stamp_history(customer_id);
    CREATE INDEX IF NOT EXISTS idx_redemptions_cust ON reward_redemptions(customer_id);
    CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions(active, created_at);
  `);

  // Migraciones automáticas con comillas simples estrictas para compatibilidad SQLite/libSQL
  const columnsToAdd = [
    { name: 'sticker_type', type: "TEXT DEFAULT 'emoji'" },
    { name: 'sticker_emoji', type: "TEXT DEFAULT '👗'" },
    { name: 'sticker_image_url', type: "TEXT DEFAULT ''" },
    { name: 'sticker_color', type: "TEXT DEFAULT '#db2777'" },
    { name: 'card_bg_color', type: "TEXT DEFAULT '#121214'" },
    { name: 'unmarked_stamp_style', type: "TEXT DEFAULT 'dashed_star'" },
    { name: 'card_pattern', type: "TEXT DEFAULT 'silk'" },
    { name: 'card_border_style', type: "TEXT DEFAULT 'gold'" },
    { name: 'card_bg_image', type: "TEXT DEFAULT ''" },
    { name: 'card_gradient_angle', type: 'INTEGER DEFAULT 145' },
    { name: 'stamp_shape', type: "TEXT DEFAULT 'rounded'" },
    { name: 'unmarked_stamp_bg', type: "TEXT DEFAULT 'rgba(0,0,0,0.4)'" },
    { name: 'unmarked_stamp_border', type: "TEXT DEFAULT 'rgba(255,255,255,0.15)'" },
    { name: 'card_font', type: "TEXT DEFAULT 'serif'" },
    { name: 'card_border_glow', type: "TEXT DEFAULT 'gold'" },
    { name: 'custom_completion_message', type: "TEXT DEFAULT ''" },
    { name: 'banner_url', type: "TEXT DEFAULT ''" },
    { name: 'program_name', type: "TEXT DEFAULT 'Programa de Fidelización'" },
    { name: 'reward_description', type: "TEXT DEFAULT '20% de Descuento o Regalo Especial'" },
    { name: 'how_it_works', type: "TEXT DEFAULT 'Acumula 10 sellos y reclama tu premio en tienda'" },
    { name: 'reward_invitations', type: 'INTEGER DEFAULT 1' },
    { name: 'max_invitations_month', type: 'INTEGER DEFAULT 5' },
    { name: 'conditions', type: "TEXT DEFAULT 'Válido en todas tus compras en tienda física'" },
    { name: 'welcome_title', type: "TEXT DEFAULT 'Bienvenida a Kass moda y estilo'" },
    { name: 'welcome_subtitle', type: "TEXT DEFAULT 'Moda de especialidad y tendencia. Descubre prendas exclusivas y acumula beneficios con cada visita.'" },
    { name: 'welcome_btn_text', type: "TEXT DEFAULT 'Entrar / Obtener mi tarjeta'" },
    { name: 'register_title', type: "TEXT DEFAULT 'Registra tu Tarjeta en 10 segundos'" },
    { name: 'register_subtitle', type: "TEXT DEFAULT 'Solo ingresa tu nombre y teléfono. Tu tarjeta quedará guardada en tu celular.'" },
    { name: 'register_btn_text', type: "TEXT DEFAULT '¡Listo! Ver mi tarjeta'" },
    { name: 'pin_hash', type: "TEXT DEFAULT ''" },
    { name: 'auth_secret', type: "TEXT DEFAULT ''" },
    { name: 'facebook', type: "TEXT DEFAULT ''" },
    { name: 'tiktok', type: "TEXT DEFAULT ''" },
    { name: 'admin_title', type: "TEXT DEFAULT 'Admin V2 Pro'" },
    { name: 'admin_logo_url', type: "TEXT DEFAULT ''" },
    { name: 'wallet_hero_url', type: "TEXT DEFAULT ''" }
  ];

  for (const col of columnsToAdd) {
    try {
      await dbRun(`ALTER TABLE business_settings ADD COLUMN ${col.name} ${col.type}`);
    } catch {
      // Ignorar si la columna ya existe
    }
  }

  // Insertar configuración inicial de Kass moda y estilo si no existe
  const checkSettings = await dbGet('SELECT id FROM business_settings WHERE id = 1');
  if (!checkSettings) {
    const defaultRewards = JSON.stringify([
      '20% de Descuento en tu próxima prenda',
      'Bono de $30.000 para tu compra',
      'Accesorio o Prenda de Regalo seleccionada',
      'Regalo Especial de Temporada Kass Moda'
    ]);

    const defaultTerms =
      '1. Presenta tu tarjeta digital o código QR antes de pagar.\n' +
      '2. Recibes 1 sello por cada compra registrada.\n' +
      '3. Al compartir tu enlace o código con amigas/os, ambos reciben 2 sellos de regalo cuando realicen su primera compra.\n' +
      '4. Al completar 10 sellos puedes elegir tu recompensa en tienda.\n' +
      '5. Las recompensas no son acumulables con otras promociones.';

    await dbRun(
      `
      INSERT INTO business_settings (
        id, name, slogan, logo_url, phone, whatsapp, instagram, address,
        primary_color, secondary_color, card_theme, card_icon,
        stamps_target, referral_bonus, rewards_list, terms, pin
      ) VALUES (
        1, 'Kass moda y estilo', 'Moda, elegancia y tendencia para ti',
        '', '+57 300 000 0000', '+57 300 000 0000', '@kassmodayestilo', 'Centro Comercial / Calle Principal',
        '#121214', '#f59e0b', 'elegance-rose', 'gem',
        10, 2, ?, ?, '1234'
      )
    `,
      [defaultRewards, defaultTerms]
    );
  }
}

export function ensureDBReady() {
  if (!initPromise) {
    initPromise = initDB().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

// Helpers para consultar y actualizar settings
export async function getBusinessSettings() {
  const row = await dbGet('SELECT * FROM business_settings WHERE id = 1');
  if (row && row.rewards_list) {
    try {
      row.rewards_list = JSON.parse(row.rewards_list);
    } catch {
      row.rewards_list = [];
    }
  }
  return row;
}

export async function updateBusinessSettings(data) {
  const rewardsJson = Array.isArray(data.rewards_list)
    ? JSON.stringify(data.rewards_list)
    : data.rewards_list;

  const n = (v) => (v === undefined ? null : v);

  await dbRun(
    `
    UPDATE business_settings SET
      name = COALESCE(?, name),
      slogan = COALESCE(?, slogan),
      logo_url = COALESCE(?, logo_url),
      phone = COALESCE(?, phone),
      whatsapp = COALESCE(?, whatsapp),
      instagram = COALESCE(?, instagram),
      facebook = COALESCE(?, facebook),
      tiktok = COALESCE(?, tiktok),
      address = COALESCE(?, address),
      primary_color = COALESCE(?, primary_color),
      secondary_color = COALESCE(?, secondary_color),
      card_theme = COALESCE(?, card_theme),
      card_icon = COALESCE(?, card_icon),
      sticker_type = COALESCE(?, sticker_type),
      sticker_emoji = COALESCE(?, sticker_emoji),
      sticker_image_url = COALESCE(?, sticker_image_url),
      sticker_color = COALESCE(?, sticker_color),
      card_bg_color = COALESCE(?, card_bg_color),
      unmarked_stamp_style = COALESCE(?, unmarked_stamp_style),
      card_pattern = COALESCE(?, card_pattern),
      card_border_style = COALESCE(?, card_border_style),
      card_bg_image = COALESCE(?, card_bg_image),
      card_gradient_angle = COALESCE(?, card_gradient_angle),
      stamp_shape = COALESCE(?, stamp_shape),
      unmarked_stamp_bg = COALESCE(?, unmarked_stamp_bg),
      unmarked_stamp_border = COALESCE(?, unmarked_stamp_border),
      card_font = COALESCE(?, card_font),
      card_border_glow = COALESCE(?, card_border_glow),
      custom_completion_message = COALESCE(?, custom_completion_message),
      banner_url = COALESCE(?, banner_url),
      program_name = COALESCE(?, program_name),
      reward_description = COALESCE(?, reward_description),
      how_it_works = COALESCE(?, how_it_works),
      reward_invitations = COALESCE(?, reward_invitations),
      max_invitations_month = COALESCE(?, max_invitations_month),
      conditions = COALESCE(?, conditions),
      welcome_title = COALESCE(?, welcome_title),
      welcome_subtitle = COALESCE(?, welcome_subtitle),
      welcome_btn_text = COALESCE(?, welcome_btn_text),
      register_title = COALESCE(?, register_title),
      register_subtitle = COALESCE(?, register_subtitle),
      register_btn_text = COALESCE(?, register_btn_text),
      stamps_target = COALESCE(?, stamps_target),
      referral_bonus = COALESCE(?, referral_bonus),
      rewards_list = COALESCE(?, rewards_list),
      terms = COALESCE(?, terms),
      admin_title = COALESCE(?, admin_title),
      admin_logo_url = COALESCE(?, admin_logo_url),
      wallet_hero_url = COALESCE(?, wallet_hero_url)
    WHERE id = 1
  `,
    [
      n(data.name), n(data.slogan), n(data.logo_url), n(data.phone), n(data.whatsapp),
      n(data.instagram), n(data.facebook), n(data.tiktok), n(data.address), n(data.primary_color), n(data.secondary_color),
      n(data.card_theme), n(data.card_icon),
      n(data.sticker_type), n(data.sticker_emoji), n(data.sticker_image_url),
      n(data.sticker_color), n(data.card_bg_color), n(data.unmarked_stamp_style),
      n(data.card_pattern), n(data.card_border_style),
      n(data.card_bg_image), n(data.card_gradient_angle), n(data.stamp_shape),
      n(data.unmarked_stamp_bg), n(data.unmarked_stamp_border),
      n(data.card_font), n(data.card_border_glow), n(data.custom_completion_message),
      n(data.banner_url), n(data.program_name), n(data.reward_description),
      n(data.how_it_works), n(data.reward_invitations), n(data.max_invitations_month),
      n(data.conditions),
      n(data.welcome_title), n(data.welcome_subtitle), n(data.welcome_btn_text),
      n(data.register_title), n(data.register_subtitle), n(data.register_btn_text),
      n(data.stamps_target), n(data.referral_bonus),
      n(rewardsJson), n(data.terms), n(data.admin_title), n(data.admin_logo_url), n(data.wallet_hero_url)
    ]
  );

  return getBusinessSettings();
}
