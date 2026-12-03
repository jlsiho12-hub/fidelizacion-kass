import crypto from 'node:crypto';
import * as firebaseStore from './firebaseStore.js';
import {
  dbGet,
  dbAll,
  dbRun,
  ensureDBReady,
  getDatabaseHealth as getSqlHealth,
  getBusinessSettings as getSqlSettings,
  updateBusinessSettings as updateSqlSettings
} from './db.js';
import { seedDemoDataIfNeeded } from './seedData.js';

const sqlStore = {
  async ensureReady() {
    await ensureDBReady();
    if (process.env.SEED_DEMO_DATA === 'true') {
      await seedDemoDataIfNeeded();
    }
  },

  getDatabaseHealth() {
    return getSqlHealth();
  },

  getBusinessSettings() {
    return getSqlSettings();
  },

  updateBusinessSettings(data) {
    return updateSqlSettings(data);
  },

  async getAuthSecret() {
    if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
    const row = await dbGet('SELECT auth_secret FROM business_settings WHERE id = 1');
    if (row?.auth_secret) return row.auth_secret;
    const generated = crypto.randomBytes(32).toString('hex');
    await dbRun('UPDATE business_settings SET auth_secret = ? WHERE id = 1', [generated]);
    return generated;
  },

  async updateAdminPinHash(newHash) {
    await dbRun('UPDATE business_settings SET pin_hash = ?, pin = ? WHERE id = 1', [newHash, '']);
  },

  async listCustomers(query = '') {
    const q = String(query || '').trim();
    if (q) {
      const search = `%${q}%`;
      return dbAll(
        `
        SELECT * FROM customers
        WHERE name LIKE ? OR phone LIKE ? OR customer_code LIKE ?
        ORDER BY created_at DESC
      `,
        [search, search, search]
      );
    }
    return dbAll('SELECT * FROM customers ORDER BY created_at DESC');
  },

  async findCustomerByCodeOrId(codeOrId) {
    const param = String(codeOrId || '').trim();
    const cleanParam = param.replace(/[\s\-()]/g, '');
    let customer = null;

    if (!isNaN(cleanParam) && cleanParam.length > 0 && cleanParam.length <= 6) {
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
    return customer || null;
  },

  async findCustomerByPhone(cleanPhone) {
    const row = await dbGet('SELECT * FROM customers WHERE phone = ?', [cleanPhone]);
    return row || null;
  },

  async findCustomerByCode(code) {
    const row = await dbGet('SELECT * FROM customers WHERE customer_code = ?', [
      String(code || '').trim().toUpperCase()
    ]);
    return row || null;
  },

  async findCustomerById(id) {
    const row = await dbGet('SELECT * FROM customers WHERE id = ?', [Number(id)]);
    return row || null;
  },

  async createCustomer(fields) {
    const info = await dbRun(
      `
      INSERT INTO customers (
        customer_code, name, phone, email, referred_by_code, referral_bonus_applied, current_stamps, total_stamps_earned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        fields.customer_code,
        fields.name,
        fields.phone,
        fields.email ?? null,
        fields.referred_by_code ?? null,
        Number(fields.referral_bonus_applied || 0),
        Number(fields.current_stamps || 0),
        Number(fields.total_stamps_earned || 0)
      ]
    );
    return dbGet('SELECT * FROM customers WHERE id = ?', [info.lastInsertRowid]);
  },

  async updateCustomer(id, fields) {
    const sets = [];
    const params = [];
    const allowed = ['name', 'phone', 'email', 'current_stamps', 'total_stamps_earned', 'cards_completed', 'referred_by_code', 'referral_bonus_applied'];
    for (const key of allowed) {
      if (fields[key] !== undefined) {
        sets.push(`${key} = ?`);
        params.push(fields[key]);
      }
    }
    if (sets.length > 0) {
      params.push(Number(id));
      await dbRun(`UPDATE customers SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    return dbGet('SELECT * FROM customers WHERE id = ?', [Number(id)]);
  },

  async deleteCustomerCascade(id) {
    const numId = Number(id);
    await dbRun('DELETE FROM stamp_history WHERE customer_id = ?', [numId]);
    await dbRun('DELETE FROM reward_redemptions WHERE customer_id = ?', [numId]);
    await dbRun('DELETE FROM customers WHERE id = ?', [numId]);
  },

  async addStampHistory(fields) {
    const info = await dbRun(
      `
      INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount)
      VALUES (?, ?, ?, ?, ?)
    `,
      [
        Number(fields.customer_id),
        fields.type || 'PURCHASE',
        Number(fields.stamps_added || 0),
        fields.note || '',
        Number(fields.purchase_amount || 0)
      ]
    );
    return dbGet('SELECT * FROM stamp_history WHERE id = ?', [info.lastInsertRowid]);
  },

  getCustomerHistory(customerId, limit = 25) {
    return dbAll(
      `
      SELECT * FROM stamp_history
      WHERE customer_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `,
      [Number(customerId), limit]
    );
  },

  getAllStampHistory() {
    return dbAll('SELECT * FROM stamp_history ORDER BY created_at ASC, id ASC');
  },

  async addRewardRedemption(fields) {
    const info = await dbRun(
      `
      INSERT INTO reward_redemptions (customer_id, reward_title, reward_type, details)
      VALUES (?, ?, ?, ?)
    `,
      [
        Number(fields.customer_id),
        fields.reward_title,
        fields.reward_type || 'DISCOUNT',
        fields.details || ''
      ]
    );
    return dbGet('SELECT * FROM reward_redemptions WHERE id = ?', [info.lastInsertRowid]);
  },

  getCustomerRedemptions(customerId) {
    return dbAll(
      `
      SELECT * FROM reward_redemptions
      WHERE customer_id = ?
      ORDER BY redeemed_at DESC, id DESC
    `,
      [Number(customerId)]
    );
  },

  getAllRewardRedemptions() {
    return dbAll('SELECT * FROM reward_redemptions ORDER BY id ASC');
  },

  async countReferredByCode(customerCode) {
    const row = await dbGet('SELECT COUNT(*) as count FROM customers WHERE referred_by_code = ?', [
      customerCode
    ]);
    return Number(row?.count || 0);
  },

  listActivePromotions(limit = 10) {
    return dbAll(
      `
      SELECT * FROM promotions
      WHERE active = 1
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `,
      [limit]
    );
  },

  async createPromotion({ title, message, image_url = '' }) {
    const info = await dbRun(
      `
      INSERT INTO promotions (title, message, image_url, active)
      VALUES (?, ?, ?, 1)
    `,
      [String(title).trim(), String(message).trim(), image_url || '']
    );
    return dbGet('SELECT * FROM promotions WHERE id = ?', [info.lastInsertRowid]);
  },

  async deletePromotion(id) {
    await dbRun('DELETE FROM promotions WHERE id = ?', [Number(id)]);
  },

  async getDbCounts() {
    const [cRow, hRow, rRow, pRow] = await Promise.all([
      dbGet('SELECT COUNT(*) as count FROM customers'),
      dbGet('SELECT COUNT(*) as count FROM stamp_history'),
      dbGet('SELECT COUNT(*) as count FROM reward_redemptions'),
      dbGet('SELECT COUNT(*) as count FROM promotions')
    ]);
    return {
      customers: Number(cRow?.count || 0),
      stamp_history: Number(hRow?.count || 0),
      reward_redemptions: Number(rRow?.count || 0),
      promotions: Number(pRow?.count || 0)
    };
  },

  async exportFullBackup() {
    const settings = await getSqlSettings();
    const { pin, pin_hash, auth_secret, ...publicSettings } = settings || {};
    const [customers, stamp_history, reward_redemptions, promotions] = await Promise.all([
      dbAll('SELECT * FROM customers ORDER BY id ASC'),
      dbAll('SELECT * FROM stamp_history ORDER BY id ASC'),
      dbAll('SELECT * FROM reward_redemptions ORDER BY id ASC'),
      dbAll('SELECT * FROM promotions ORDER BY id ASC')
    ]);
    return {
      business_settings: publicSettings,
      customers,
      stamp_history,
      reward_redemptions,
      promotions
    };
  },

  async restoreFullBackup(backup = {}) {
    if (backup.business_settings && typeof backup.business_settings === 'object') {
      await updateSqlSettings(backup.business_settings);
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

    return {
      customers: customers.length,
      stamp_history: history.length,
      reward_redemptions: redemptions.length,
      promotions: promotions.length
    };
  }
};

export const store = firebaseStore.isFirebaseConfigured() ? firebaseStore : sqlStore;
export default store;
