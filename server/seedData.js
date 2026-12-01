import { dbGet, dbRun } from './db.js';

export async function seedDemoDataIfNeeded() {
  // Solo poblar datos demo si se habilita explícitamente (evita re-inyectar clientes falsos en producción)
  if (process.env.SEED_DEMO_DATA !== 'true') {
    return;
  }

  const row = await dbGet('SELECT count(*) as c FROM customers');
  const count = Number(row?.c || 0);
  if (count >= 5) {
    console.log('Base de datos ya cuenta con clientes suficientes.');
    return;
  }

  console.log('Inicializando datos de muestra de clientes y ritmo de visitas...');

  const now = new Date();
  const subDays = (d, days, hours = 16) => {
    const date = new Date(d);
    date.setDate(date.getDate() - days);
    date.setHours(hours, 0, 0, 0);
    return date.toISOString().replace('T', ' ').substring(0, 19);
  };

  const demoCustomers = [
    {
      code: '1937',
      name: 'Valentina Gómez',
      phone: '3105551234',
      email: 'valentina@gmail.com',
      current_stamps: 8,
      total_stamps_earned: 8,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 60,
      visits: [55, 47, 40, 31, 22, 12, 3]
    },
    {
      code: '8821',
      name: 'Camila Restrepo',
      phone: '3124445678',
      email: 'camila.r@outlook.com',
      current_stamps: 10,
      total_stamps_earned: 10,
      cards_completed: 0,
      referred_by: '1937',
      created_days_ago: 75,
      visits: [70, 58, 44, 30, 16, 4]
    },
    {
      code: '4290',
      name: 'Mariana Silva',
      phone: '3153339012',
      email: 'mariana.silva@gmail.com',
      current_stamps: 3,
      total_stamps_earned: 3,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 35,
      visits: [28, 18, 8]
    },
    {
      code: '5123',
      name: 'Sofía Vargas',
      phone: '3202223456',
      email: 'sofi.v@gmail.com',
      current_stamps: 2,
      total_stamps_earned: 2,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 25,
      visits: [20, 10]
    },
    {
      code: '6744',
      name: 'Daniela Morales',
      phone: '3187778901',
      email: 'daniela.m@hotmail.com',
      current_stamps: 1,
      total_stamps_earned: 1,
      cards_completed: 0,
      referred_by: '1937',
      created_days_ago: 5,
      visits: [4]
    },
    {
      code: '3089',
      name: 'Andrea Peña',
      phone: '3119994321',
      email: 'andrea.pena@gmail.com',
      current_stamps: 4,
      total_stamps_earned: 4,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 50,
      visits: [38, 28, 18]
    },
    {
      code: '7412',
      name: 'Laura Sánchez',
      phone: '3168887654',
      email: 'laura.s@gmail.com',
      current_stamps: 3,
      total_stamps_earned: 3,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 120,
      visits: [110, 95, 72]
    },
    {
      code: '9031',
      name: 'Carolina Mejía',
      phone: '3141112233',
      email: 'carolina.mejia@gmail.com',
      current_stamps: 1,
      total_stamps_earned: 1,
      cards_completed: 0,
      referred_by: null,
      created_days_ago: 105,
      visits: [98]
    }
  ];

  for (const c of demoCustomers) {
    const existing = await dbGet(
      'SELECT id FROM customers WHERE phone = ? OR customer_code = ?',
      [c.phone, c.code]
    );
    let custId = existing?.id;
    if (!existing) {
      const regDate = subDays(now, c.created_days_ago, 11);
      const info = await dbRun(
        `
        INSERT INTO customers (
          customer_code, name, phone, email, current_stamps, total_stamps_earned,
          cards_completed, referred_by_code, referral_bonus_applied, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          c.code,
          c.name,
          c.phone,
          c.email,
          c.current_stamps,
          c.total_stamps_earned,
          c.cards_completed,
          c.referred_by,
          c.referred_by ? 1 : 0,
          regDate
        ]
      );
      custId = info.lastInsertRowid;
    }

    for (const vDays of c.visits) {
      const hour = vDays % 3 === 0 ? 16 : vDays % 2 === 0 ? 17 : 14;
      const visitDate = subDays(now, vDays, hour);
      await dbRun(
        `
        INSERT INTO stamp_history (customer_id, type, stamps_added, note, purchase_amount, created_at)
        VALUES (?, 'PURCHASE', 1, 'Compra de prenda en boutique', 85000, ?)
      `,
        [custId, visitDate]
      );
    }
  }

  console.log('Clientes de prueba generados con éxito.');
}
