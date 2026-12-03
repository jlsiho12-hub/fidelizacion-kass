import crypto from 'node:crypto';

/**
 * Genera el enlace oficial "Save to Google Wallet" firmado con RS256
 * usando las credenciales de Google Wallet API (Loyalty Pass).
 *
 * Variables de entorno requeridas en Vercel / servidor:
 * - GOOGLE_WALLET_ISSUER_ID
 * - GOOGLE_WALLET_CLIENT_EMAIL
 * - GOOGLE_WALLET_PRIVATE_KEY
 */
export function isGoogleWalletConfigured() {
  return Boolean(
    process.env.GOOGLE_WALLET_ISSUER_ID &&
    process.env.GOOGLE_WALLET_CLIENT_EMAIL &&
    process.env.GOOGLE_WALLET_PRIVATE_KEY
  );
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function createGoogleWalletSaveUrl({ customer, settings, origin }) {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
  const clientEmail = process.env.GOOGLE_WALLET_CLIENT_EMAIL;
  const rawPrivateKey = process.env.GOOGLE_WALLET_PRIVATE_KEY || '';
  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  if (!issuerId || !clientEmail || !privateKey) {
    return null;
  }

  const classId = `${issuerId}.kass_moda_loyalty_v1`;
  const objectId = `${issuerId}.customer_${customer.customer_code}_${customer.id}`;
  const stampsTarget = settings?.stamps_target || 10;
  const currentStamps = customer?.current_stamps || 0;

  const loyaltyClass = {
    id: classId,
    issuerName: settings?.name || 'Kass moda y estilo',
    programName: settings?.program_name || 'Club Kass Moda',
    reviewStatus: 'UNDER_REVIEW',
    hexBackgroundColor: settings?.card_bg_color || '#121214',
    programLogo: {
      sourceUri: {
        uri: origin ? `${origin}/kass-icon-512.png` : 'https://fidelizacion-kass.vercel.app/kass-icon-512.png'
      },
      contentDescription: {
        defaultValue: {
          language: 'es',
          value: settings?.name || 'Kass moda y estilo'
        }
      }
    }
  };

  const loyaltyObject = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    accountId: customer.customer_code,
    accountName: customer.name,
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

  const claims = {
    iss: clientEmail,
    aud: 'google',
    origins: origin ? [origin] : [],
    typ: 'savetowallet',
    iat: Math.floor(Date.now() / 1000),
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject]
    }
  };

  const header = { alg: 'RS256', typ: 'JWT' };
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

  const jwt = `${unsignedToken}.${signature}`;
  return `https://pay.google.com/gp/v/save/${jwt}`;
}
