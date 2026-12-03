import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * Genera y sincroniza tarjetas oficiales de Google Wallet (Loyalty Pass)
 * firmadas con RS256 usando las credenciales de servicio.
 *
 * Variables de entorno en Vercel / servidor:
 * - GOOGLE_WALLET_ISSUER_ID (obligatorio)
 * - Reutiliza automáticamente FIREBASE_SERVICE_ACCOUNT_JSON o GOOGLE_APPLICATION_CREDENTIALS,
 *   o usa GOOGLE_WALLET_CLIENT_EMAIL + GOOGLE_WALLET_PRIVATE_KEY si se especifican.
 */

let cachedOAuthToken = '';
let cachedOAuthExp = 0;

function parseServiceAccountCredentials() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (raw) {
    try {
      const parsed = raw.startsWith('{')
        ? JSON.parse(raw)
        : JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
      if (parsed?.client_email && parsed?.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n')
        };
      }
    } catch {
      return null;
    }
  }

  const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (credPath && fs.existsSync(credPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(credPath, 'utf8'));
      if (parsed?.client_email && parsed?.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n')
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function getWalletCredentials() {
  const issuerId = (process.env.GOOGLE_WALLET_ISSUER_ID || '').trim();
  const explicitEmail = (process.env.GOOGLE_WALLET_CLIENT_EMAIL || '').trim();
  const explicitKey = (process.env.GOOGLE_WALLET_PRIVATE_KEY || '').trim();

  if (explicitEmail && explicitKey) {
    return {
      issuerId,
      clientEmail: explicitEmail,
      privateKey: explicitKey.replace(/\\n/g, '\n')
    };
  }

  const sa = parseServiceAccountCredentials();
  return {
    issuerId,
    clientEmail: sa?.clientEmail || '',
    privateKey: sa?.privateKey || ''
  };
}

export function isGoogleWalletConfigured() {
  const { issuerId, clientEmail, privateKey } = getWalletCredentials();
  return Boolean(issuerId && clientEmail && privateKey);
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signJwtRs256(header, claims, privateKey) {
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedClaims = base64url(JSON.stringify(claims));
  const unsignedToken = `${encodedHeader}.${encodedClaims}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedToken);
  signer.end();
  const signature = signer
    .sign(privateKey, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${unsignedToken}.${signature}`;
}

function sanitizeHexColor(color, fallback = '#121214') {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim())
    ? color.trim()
    : fallback;
}

function buildVisualStampBar(currentStamps, stampsTarget) {
  const target = Math.max(1, Math.min(16, Number(stampsTarget || 10)));
  const filled = Math.max(0, Math.min(target, Number(currentStamps || 0)));

  if (filled >= target) {
    return `${Array(Math.max(0, target - 1)).fill('🛍️').concat(['🏆']).join(' ')}`;
  }

  const slots = [];
  for (let i = 0; i < target; i++) {
    if (i < filled) {
      slots.push('🛍️');
    } else if (i === target - 1) {
      slots.push('🎁');
    } else {
      slots.push('○');
    }
  }
  return slots.join(' ');
}

export function buildLoyaltyClassPayload(issuerId, settings, origin) {
  const effectiveOrigin = (origin || 'https://fidelizacion-kass.vercel.app').replace(/\/$/, '');
  const classId = `${issuerId}.kass_moda_loyalty_v1`;
  const payload = {
    id: classId,
    issuerName: settings?.name || 'Kass moda y estilo',
    programName: settings?.program_name || 'Club Kass Moda',
    reviewStatus: 'UNDER_REVIEW',
    hexBackgroundColor: sanitizeHexColor(settings?.card_bg_color),
    countryCode: 'CO',
    homepageUri: {
      uri: effectiveOrigin,
      description: settings?.name || 'Kass moda y estilo'
    },
    programLogo: {
      sourceUri: {
        uri: `${effectiveOrigin}/kass-wallet-logo-round.png`
      },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: settings?.name || 'Kass moda y estilo'
        }
      }
    },
    classTemplateInfo: {
      cardTemplateOverride: {
        cardRowTemplateInfos: [
          {
            twoItems: {
              startItem: {
                firstValue: {
                  fields: [{ fieldPath: 'object.loyaltyPoints' }]
                }
              },
              endItem: {
                firstValue: {
                  fields: [{ fieldPath: 'object.secondaryLoyaltyPoints' }]
                }
              }
            }
          },
          {
            oneItem: {
              item: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['stamps_progress']" }]
                }
              }
            }
          },
          {
            twoItems: {
              startItem: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['member_info']" }]
                }
              },
              endItem: {
                firstValue: {
                  fields: [{ fieldPath: "object.textModulesData['reward_info']" }]
                }
              }
            }
          }
        ]
      }
    }
  };

  const customHero = (settings?.wallet_hero_url || '').trim();
  if (customHero) {
    const heroHash = crypto.createHash('md5').update(customHero).digest('hex').slice(0, 8);
    const heroUri = /^https:\/\//i.test(customHero)
      ? customHero
      : `${effectiveOrigin}/api/wallet-hero.jpg?v=${heroHash}`;
    payload.heroImage = {
      sourceUri: { uri: heroUri },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: `Tarjeta ${settings?.name || 'Kass moda y estilo'}`
        }
      }
    };
  } else if (
    settings?.banner_url &&
    /^https:\/\//i.test(settings.banner_url.trim()) &&
    settings.banner_url.trim().length <= 1024
  ) {
    payload.heroImage = {
      sourceUri: {
        uri: settings.banner_url.trim()
      },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: `Portada ${settings?.name || 'Kass moda y estilo'}`
        }
      }
    };
  }

  return payload;
}

export function buildLoyaltyObjectPayload(issuerId, customer, settings, origin) {
  const effectiveOrigin = (origin || 'https://fidelizacion-kass.vercel.app').replace(/\/$/, '');
  const classId = `${issuerId}.kass_moda_loyalty_v1`;
  const objectId = `${issuerId}.customer_${customer.customer_code}_${customer.id}`;
  const stampsTarget = Math.max(1, Math.min(16, Number(settings?.stamps_target || 10)));
  const currentStamps = Number(customer?.current_stamps || 0);
  const filledVisual = Math.max(0, Math.min(stampsTarget, currentStamps));
  const bgClean = sanitizeHexColor(settings?.card_bg_color, '#121214').replace('#', '');
  const accentClean = sanitizeHexColor(settings?.card_accent_color, '#f59e0b').replace('#', '');
  const stampsHeroUri = `${effectiveOrigin}/api/wallet-stamps.png?filled=${filledVisual}&target=${stampsTarget}&bg=${bgClean}&accent=${accentClean}&v=1`;

  return {
    id: objectId,
    classId,
    state: 'ACTIVE',
    accountId: customer.customer_code,
    accountName: customer.name,
    heroImage: {
      sourceUri: {
        uri: stampsHeroUri
      },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: `${currentStamps} de ${stampsTarget} sellos acumulados`
        }
      }
    },
    loyaltyPoints: {
      label: 'Sellos',
      balance: {
        string: `${currentStamps} / ${stampsTarget}`
      }
    },
    secondaryLoyaltyPoints: {
      label: 'Código Invitación',
      balance: {
        string: customer.customer_code
      }
    },
    barcode: {
      type: 'QR_CODE',
      value: customer.customer_code,
      alternateText: customer.customer_code
    },
    textModulesData: [
      {
        header: 'Tus Sellos VIP',
        body: buildVisualStampBar(currentStamps, stampsTarget),
        id: 'stamps_progress'
      },
      {
        header: 'Cliente VIP',
        body: customer.name,
        id: 'member_info'
      },
      {
        header: 'Premio al completar',
        body: settings?.reward_description || '20% de Descuento o Regalo Especial',
        id: 'reward_info'
      },
      {
        header: 'Invita y gana',
        body: `Comparte tu código ${customer.customer_code} y ambas ganan ${settings?.referral_bonus || 2} sellos.`,
        id: 'referral_info'
      }
    ]
  };
}

export function createGoogleWalletSaveUrl({ customer, settings, origin }) {
  const { issuerId, clientEmail, privateKey } = getWalletCredentials();
  if (!issuerId || !clientEmail || !privateKey) {
    return null;
  }

  const effectiveOrigin = (origin || 'https://fidelizacion-kass.vercel.app').replace(/\/$/, '');
  const loyaltyClass = buildLoyaltyClassPayload(issuerId, settings, effectiveOrigin);
  const loyaltyObject = buildLoyaltyObjectPayload(issuerId, customer, settings, effectiveOrigin);

  const claims = {
    iss: clientEmail,
    aud: 'google',
    origins: [effectiveOrigin],
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject]
    }
  };

  const jwt = signJwtRs256({ alg: 'RS256', typ: 'JWT' }, claims, privateKey);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

async function getGoogleWalletAccessToken() {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedOAuthToken && nowSec < cachedOAuthExp - 60) {
    return cachedOAuthToken;
  }

  const { clientEmail, privateKey } = getWalletCredentials();
  if (!clientEmail || !privateKey) return null;

  const assertion = signJwtRs256(
    { alg: 'RS256', typ: 'JWT' },
    {
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600
    },
    privateKey
  );

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }),
    signal: AbortSignal.timeout(4000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OAuth Google Wallet (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  cachedOAuthToken = data.access_token || '';
  cachedOAuthExp = nowSec + Number(data.expires_in || 3500);
  return cachedOAuthToken;
}

/**
 * Actualiza el diseño global (loyaltyClass) en los servidores de Google Wallet
 * cuando cambias colores, nombre o recompensa en /admin.
 */
export async function syncGoogleWalletClass(settings, origin) {
  if (!isGoogleWalletConfigured()) return { synced: false, reason: 'not_configured' };
  try {
    const { issuerId } = getWalletCredentials();
    const token = await getGoogleWalletAccessToken();
    if (!token) return { synced: false, reason: 'no_token' };

    const classPayload = buildLoyaltyClassPayload(issuerId, settings, origin);
    const url = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass/${encodeURIComponent(classPayload.id)}`;

    const checkRes = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3500)
    });

    if (checkRes.ok) {
      // Google Wallet API exige reviewStatus: 'UNDER_REVIEW' en PATCH incluso si la clase ya está 'approved';
      // de lo contrario devuelve HTTP 400 "Invalid review status APPROVED". Mantenerlo preserva el estado 'approved'.
      const patchRes = await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(classPayload),
        signal: AbortSignal.timeout(3500)
      });
      return { synced: patchRes.ok, status: patchRes.status };
    }

    if (checkRes.status === 404) {
      const createRes = await fetch('https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(classPayload),
        signal: AbortSignal.timeout(3500)
      });
      return { synced: createRes.ok, status: createRes.status };
    }

    return { synced: false, status: checkRes.status };
  } catch (err) {
    console.warn('syncGoogleWalletClass warning:', err.message);
    return { synced: false, reason: err.message };
  }
}

function buildLoyaltyObjectPatchBody(objPayload) {
  return {
    accountName: objPayload.accountName,
    heroImage: objPayload.heroImage,
    loyaltyPoints: objPayload.loyaltyPoints,
    secondaryLoyaltyPoints: objPayload.secondaryLoyaltyPoints,
    textModulesData: objPayload.textModulesData,
    barcode: objPayload.barcode,
    state: 'ACTIVE'
  };
}

/**
 * Asegura la clase y pre-crea/actualiza el objeto en la API REST de Google Wallet
 * para emitir un JWT ligero que referencia únicamente el objeto pre-creado.
 */
export async function createOrUpdateGoogleWalletSaveUrl({ customer, settings, origin }) {
  const { issuerId, clientEmail, privateKey } = getWalletCredentials();
  if (!issuerId || !clientEmail || !privateKey) {
    return { saveUrl: null, objectSynced: false, reason: 'not_configured' };
  }

  const effectiveOrigin = (origin || 'https://fidelizacion-kass.vercel.app').replace(/\/$/, '');
  const classPayload = buildLoyaltyClassPayload(issuerId, settings, effectiveOrigin);
  const objPayload = buildLoyaltyObjectPayload(issuerId, customer, settings, effectiveOrigin);

  try {
    const token = await getGoogleWalletAccessToken();
    if (!token) {
      throw new Error('No se pudo obtener token OAuth de Google Wallet');
    }

    const classUrl = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass/${encodeURIComponent(classPayload.id)}`;
    let classRes = await fetch(classUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000)
    });

    if (classRes.status === 404) {
      classRes = await fetch('https://walletobjects.googleapis.com/walletobjects/v1/loyaltyClass', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(classPayload),
        signal: AbortSignal.timeout(4000)
      });
    }

    if (!classRes.ok) {
      const errBody = await classRes.text().catch(() => '');
      throw new Error(`loyaltyClass (${classRes.status}): ${errBody.slice(0, 220)}`);
    }

    const objectUrl = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objPayload.id)}`;
    const existingObjRes = await fetch(objectUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000)
    });

    let upsertRes;
    if (existingObjRes.status === 404) {
      upsertRes = await fetch('https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(objPayload),
        signal: AbortSignal.timeout(4000)
      });
    } else if (existingObjRes.ok) {
      upsertRes = await fetch(objectUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(buildLoyaltyObjectPatchBody(objPayload)),
        signal: AbortSignal.timeout(4000)
      });
    } else {
      upsertRes = existingObjRes;
    }

    if (!upsertRes.ok) {
      const errBody = await upsertRes.text().catch(() => '');
      throw new Error(`loyaltyObject (${upsertRes.status}): ${errBody.slice(0, 220)}`);
    }

    const claims = {
      iss: clientEmail,
      aud: 'google',
      origins: [effectiveOrigin],
      typ: 'savetowallet',
      iat: Math.floor(Date.now() / 1000),
      payload: {
        loyaltyObjects: [{ id: objPayload.id }]
      }
    };

    const jwt = signJwtRs256({ alg: 'RS256', typ: 'JWT' }, claims, privateKey);
    return {
      saveUrl: `https://pay.google.com/gp/v/save/${jwt}`,
      objectSynced: true,
      objectId: objPayload.id,
      classId: classPayload.id
    };
  } catch (err) {
    console.warn('createOrUpdateGoogleWalletSaveUrl warning:', err.message);
    return {
      saveUrl: createGoogleWalletSaveUrl({ customer, settings, origin }),
      objectSynced: false,
      objectId: objPayload.id,
      classId: classPayload.id,
      syncError: err.message
    };
  }
}

/**
 * Sincroniza en tiempo real los sellos actuales del cliente con su tarjeta
 * guardada en Google Wallet (si el cliente ya la guardó previamente).
 */
export async function syncCustomerGoogleWallet(customer, settings, origin) {
  if (!isGoogleWalletConfigured() || !customer?.customer_code) {
    return { synced: false, reason: 'not_configured' };
  }
  try {
    const { issuerId } = getWalletCredentials();
    const token = await getGoogleWalletAccessToken();
    if (!token) return { synced: false, reason: 'no_token' };

    const objPayload = buildLoyaltyObjectPayload(issuerId, customer, settings, origin);
    const url = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objPayload.id)}`;

    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(buildLoyaltyObjectPatchBody(objPayload)),
      signal: AbortSignal.timeout(3500)
    });

    if (res.status === 404) {
      return { synced: false, status: 404, reason: 'not_saved_in_wallet_yet' };
    }
    return { synced: res.ok, status: res.status };
  } catch (err) {
    console.warn('syncCustomerGoogleWallet warning:', err.message);
    return { synced: false, reason: err.message };
  }
}
