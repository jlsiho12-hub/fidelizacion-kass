# Guía Maestra y Bitácora Técnica — Tarjeta de Fidelización Digital & Google Wallet

> **Proyecto base:** Kass moda y estilo (`https://fidelizacion-kass.vercel.app`)  
> **Stack:** React + Vite + Tailwind CSS + Express (Vercel Serverless) + Firebase Cloud Firestore (`firebase-admin`) + Google Wallet API (`walletobjects`)

---

## 1. Arquitectura y Flujo Real de Uso

### Flujo del Cliente (`/` — App Pública)
1. El cliente escanea el **QR de unión** en tienda (generado en `/admin` → **QR de unión**) o entra por el enlace de referido (`/?ref=XXXX`).
2. Se registra en **10 segundos** con su **nombre y teléfono**. El sistema crea su perfil permanente en **Cloud Firestore** (`customers`) con código único de 4 dígitos y QR personal.
3. En su pantalla principal ve su tarjeta VIP de sellos, el botón visual **Añadir a Google Wallet** (con el logo oficial justo debajo de la tarjeta), promociones activas, redes sociales, QR para caja y el botón **Guardar en Celular** (con instructivo PWA para iOS/Android + descarga de tarjeta en PNG).
4. **Google Wallet + App Web sincronizadas:** ambos muestran el **mismo código QR de 4 dígitos**. En caja puedes escanear indistintamente el QR de la app web o el QR guardado en Google Wallet; al marcar o canjear un sello en `/admin`, el servidor actualiza Firestore **y sincroniza automáticamente el pase en Google Wallet** mediante `PATCH` a `walletobjects.googleapis.com`.
5. El cliente cuenta con un botón discreto **Cerrar sesión** arriba a la derecha de su portada para salir de su sesión en ese dispositivo.

### Flujo del Administrador (`/admin` — Panel Privado)
- Completamente aislado de `/` (las clientas nunca ven controles administrativos, Firebase ni respaldos).
- Protegido con PIN + cookie cifrada HMAC `HttpOnly` (`AUTH_SECRET`).
- Instalable como app independiente en el celular mediante `/admin-manifest.json` (botón **Instalar App** en la barra superior).
- Incluye búsqueda predictiva en **Marcar sello**, gestión/edición/eliminación de clientes protegida con PIN, gestor de **Promociones**, **Métricas & Ritmo**, **QR de unión** e indicador de estado de base de datos (**Firebase Nube**) con **Descargar Respaldo JSON**.

---

## 2. Bitácora de Errores Críticos Resueltos (Para No Repetirlos)

| # | Problema encontrado | Causa raíz | Solución definitiva |
| :--- | :--- | :--- | :--- |
| **1** | Clientes reales y diseños desaparecían horas después en Vercel | Vercel Serverless tiene sistema de archivos de solo lectura y `/tmp` es **efímero** (se borra al reiniciar contenedor o hacer redeploy). Además `seedData.js` reinyectaba datos demo si había `< 5` clientes. | Migración a **Firebase Cloud Firestore** (`server/firebaseStore.js`) y `SEED_DEMO_DATA=false` por defecto. |
| **2** | Error `HTTP 500` al buscar clientes por teléfono en SQLite | `node:sqlite` / libSQL estricto rechaza comillas dobles (`" "`) en `REPLACE(...)` y `ALTER TABLE ... DEFAULT "..."`, tratándolas como columnas inexistentes. | Usar siempre **comillas simples** `' '` en SQL y migraciones (`server/db.js`, `server/store.js`). |
| **3** | Personalización no se guardaba (`TypeError` en parámetros) | Enviar campos `undefined` desde formularios parciales rompía SQLite, y `formData` en `AdminDashboard.jsx` no se resincronizaba al recargar `settings`. | Normalizar `undefined -> null` en backend, sincronizar `formData` con `useEffect([settings])` y activar `ignoreUndefinedProperties: true` en Firestore. |
| **4** | Imágenes pesadas no guardaban en Vercel (`413 Payload Too Large`) | Fotos directas de cámara en Base64 superaban el límite de 4.5 MB de Vercel Serverless. | Comprimir toda imagen en el navegador con `compressImageFile()` (`src/utils/themeUtils.js`) antes de enviarla al API. |
| **5** | Icono PWA viejo seguía saliendo al instalar en celular | Caché agresivo de iOS/Android sobre `/kass-app-icon.jpg` sin PNGs estándar ni versionado. | Generar PNGs reales `192x192` y `512x512`, versionar rutas (`?v=3`), usar manifiestos separados (`manifest.json` y `admin-manifest.json`) y eliminar el acceso directo viejo antes de reinstalar. |
| **6** | Logo rechazado / cortado en Google Wallet Console | Google exige imagen circular o centrada entre `640x640` y `1024x1024` px (`< 5 MB`), y las esquinas cuadradas se cortaban. | Generar `public/kass-wallet-logo-round.png` (`800x800` px circular con margen interno seguro). |
| **7** | `FUNCTION_INVOCATION_FAILED` al desplegar refactor en Vercel | `server/analytics.js` conservaba un `import { db } from './db.js'` sin usar después de refactorizar exports. | Verificar siempre la importación de `api/index.js` con `VERCEL=1` y probar endpoints reales tras desplegar (`vercel logs` si falla). |
| **8** | API de Google Wallet habilitada en proyecto equivocado | Cuando Firebase y Google Pay Console están en cuentas Google distintas, la API `walletobjects.googleapis.com` debe habilitarse **en el proyecto de Firebase** (`firebase-adminsdk-...`) y esa cuenta robot debe invitarse como **Desarrollador** en Google Pay Console. | Habilitar API en el proyecto dueño de la cuenta de servicio e invitar ese correo `@...iam.gserviceaccount.com` en **Usuarios** de Google Pay & Wallet Console. |
| **9** | Error al guardar Portada/Logo PNG desde `/admin` | `toDataURL('image/png')` ignora compresión y guarda imágenes >1 MB; además almacenar 6 imágenes en un solo documento `business_settings/main` supera el límite de **1 MB** de Firestore. | Compresión adaptativa `< 180 KB` en `themeUtils.js` (WebP transparente para logos, JPEG para portadas) y separación en documentos individuales dentro de `business_assets/<campo>` en `firebaseStore.js`. |
| **10** | Google Wallet muestra *"Este pase solo se utiliza para hacer pruebas. Pide a tu administrador que te dé acceso"* | Todo emisor nuevo nace en **Modo Demo**. Si aún no se aprueba **Solicitar acceso de publicación** (o la cuenta Gmail que abre el pase sigue en estado *Pendiente* en Usuarios y no está en Cuentas de prueba), Google bloquea la descarga del pase. | 1) Hacer clic en **Solicitar** (*Solicitar acceso de publicación*) tras completar Perfil de Empresa; 2) Para probar antes de la aprobación (2–3 días), abrir el enlace con el correo **Administrador** o agregar el Gmail de prueba en **Cuentas de prueba** / aceptar la invitación para que pase de *Pendiente* a *Desarrollador*. |
| **11** | `syncGoogleWalletClass` falla con `HTTP 400` (`Invalid review status "APPROVED"`) al actualizar diseño | La API REST `walletobjects` rechaza un `PATCH` a `loyaltyClass` si se omite `reviewStatus` cuando la clase ya figura como `approved`. | Enviar explícitamente `reviewStatus: 'UNDER_REVIEW'` en el body del `PATCH` (`server/googleWallet.js`); Google actualiza los campos con `HTTP 200` y conserva el estado `approved`. |
| **12** | JWT largo con `loyaltyClasses` embebida puede fallar o chocar con la clase existente y `rel="noreferrer"` oculta el `Referer` | Reenviar toda la definición de `loyaltyClasses` dentro del `savetowallet` JWT cuando la clase ya existe en Google (y enviar `noreferrer` junto a `origins`) dificulta validar errores y recorta señales de origen. | Pre-crear/actualizar el `loyaltyObject` vía API REST (`POST`/`PATCH`) en `createOrUpdateGoogleWalletSaveUrl`, firmar un JWT ligero con solo `{ loyaltyObjects: [{ id }] }` y usar `rel="noopener"` en el enlace del cliente (`CustomerCardView.jsx`). |

---

## 3. Guía Paso a Paso para Desplegar en un Nuevo Negocio (15 Minutos)

### Paso A — Preparar el código e identidad visual
1. Clonar/copiar este repositorio para el nuevo negocio.
2. Reemplazar los iconos de marca en `public/`:
   - `public/kass-app-icon.jpg` (1024×1024) y PNGs `192×192` / `512×512` (oscuros/principales para **Clientes**)
   - `public/admin-icon-192.png` y `public/admin-icon-512.png` (blancos o de otro color para distinguir la app **Admin PRO**)
   - `public/kass-wallet-logo-round.png` (800×800 circular con borde limpio para Google Wallet)
3. Actualizar nombre corto, título y versión `?v=` en:
   - `public/manifest.json` (`short_name`, `name`, `icons`)
   - `public/admin-manifest.json` (`short_name`, `name`, `start_url: "/admin"`)
   - `index.html` (`<title>`, `apple-mobile-web-app-title`, `<link rel="icon">`)
   - `src/App.jsx` (`document.title` y `apple-mobile-web-app-title` en `/admin`)
   - `server/googleWallet.js` (`effectiveOrigin` de respaldo y `classId`)

### Paso B — Crear Firebase exclusivo (Base de Datos Permanente)
1. Crear un proyecto Firebase nuevo e independiente para el negocio:
   ```bash
   npx -y firebase-tools@latest projects:create <id-proyecto-negocio> --display-name "<Nombre Negocio>"
   ```
2. Actualizar `.firebaserc` con el nuevo `<id-proyecto-negocio>`.
3. Habilitar Firestore, crear la base `(default)` y desplegar las reglas seguras ([firestore.rules](file:///c:/Users/josel/Downloads/fidelizacion%20kass/firestore.rules) bloquea lecturas/escrituras directas desde cliente porque solo accede el servidor):
   ```bash
   npx -y firebase-tools@latest deploy --only firestore:rules --project <id-proyecto-negocio>
   ```
4. Ir a Firebase Console → **Configuración del proyecto → Cuentas de servicio → SDK de Firebase Admin → Generar nueva clave privada** y descargar el `.json`.  
   > ⚠️ **Nunca subas ese archivo `.json` a GitHub.** Verifica que `.gitignore` conserve `.env`, `.vercel` y `*firebase-adminsdk*.json`.

### Paso C — Configurar Google Wallet (Tarjetas Nativas Android)
1. **Habilitar Google Wallet API** en el **proyecto Firebase** creado en el Paso B:  
   `https://console.cloud.google.com/apis/library/walletobjects.googleapis.com?project=<id-proyecto-negocio>` → clic en **Habilitar**.
2. Entrar a [Google Pay & Wallet Console](https://pay.google.com/business/console):
   - Ir a **API de Google Wallet** → **Build your first pass** para generar el **ID de entidad emisora (Issuer ID)** (~19 dígitos).
   - Completar **Perfil de Empresa** (`Business identity`: *Particular* o *Empresa* según corresponda + `Business information`: logo `800×800` circular, MCC `5621`/`5691`/`5699`, sitio web y correo/teléfono de soporte).
   - En **API de Google Wallet**, hacer clic en **Solicitar** (*Solicitar acceso de publicación*) para habilitar la emisión pública a todos los clientes (mientras tanto funciona en modo prueba para usuarios invitados).
3. En Google Pay & Wallet Console → **Usuarios → Invitar a un usuario**:
   - Pegar el `client_email` de la cuenta de servicio de Firebase (ejemplo: `firebase-adminsdk-xxxxx@<id-proyecto-negocio>.iam.gserviceaccount.com`) con rol **Desarrollador**.

### Paso D — Configurar Vercel y Desplegar
1. Instalar/iniciar sesión en Vercel CLI (o desde el panel web de Vercel):
   ```bash
   npx -y vercel login
   npx -y vercel link --yes --project <nombre-proyecto-vercel>
   ```
2. Cargar las variables de entorno en **Production** y **Preview** (ver [.env.example](file:///c:/Users/josel/Downloads/fidelizacion%20kass/.env.example)):
   - `FIREBASE_SERVICE_ACCOUNT_JSON` → contenido del `.json` descargado en el Paso B (o codificado en Base64 en una sola línea).
   - `AUTH_SECRET` → cadena aleatoria larga (+32 caracteres) para firmar cookies `HttpOnly`.
   - `SEED_DEMO_DATA` → `false` (obligatorio en producción).
   - `GOOGLE_WALLET_ISSUER_ID` → número de ~19 dígitos obtenido en el Paso C.
3. Desplegar a producción:
   ```bash
   npx -y vercel --prod --yes
   ```

---

## 4. Checklist de Verificación Final ("Prueba de Fuego")

- [ ] `GET https://<dominio>/api/settings` responde `HTTP 200` JSON sin errores.
- [ ] Al entrar a `https://<dominio>/admin`, aparece la insignia verde **Firebase Nube** (y ninguna alerta de `/tmp`).
- [ ] Cambiar el PIN por defecto (`1234`) desde **Cambiar PIN** en `/admin`.
- [ ] Probar diseño en **Mi página & Tarjeta → Publicar cambios**, recargar página y confirmar persistencia.
- [ ] Abrir el **QR de unión** desde `/admin`, registrar un cliente real de prueba y verificar que aparece en Firestore (`customers`) y en `/admin → Clientes`.
- [ ] Confirmar que el botón **Añadir a Google Wallet** abre el pase oficial y que al sumar un sello en `/admin → Marcar sello` el saldo se actualiza.
- [ ] Eliminar el cliente de prueba usando la verificación con **Código de ingreso (PIN)** en `/admin → Clientes` y descargar un **Respaldo JSON** limpio inicial.

---

## 5. Nota sobre Apple Wallet (`.pkpass` en iPhone)
- Google Wallet es gratuito usando Google Pay & Wallet Console + cuenta de servicio de Firebase.
- **Apple Wallet** requiere una cuenta activa de **Apple Developer Program** ($99 USD/año) para emitir un **Pass Type ID**, certificado de firma `.p12` y certificado Apple WWDR para generar archivos `.pkpass` firmados en `/api/customers/:codeOrId/apple-wallet`.
- Mientras el negocio no cuente con cuenta Apple Developer, los usuarios de iPhone cuentan en **Guardar en Celular** con el instructivo paso a paso para **instalar la app web en Safari con el icono oficial** y descargar su **Tarjeta Gold VIP** en imagen para la galería.

---

## 6. Prompt Maestro Listo para Copiar y Pegar (Replicar para un Nuevo Negocio)

Cuando vendas esta aplicación a una nueva empresa, abre un nuevo chat con este proyecto clonado (o vacío tomando esta arquitectura), copia el bloque completo de abajo, **llena únicamente los datos entre corchetes `[...]`** y envíalo.

> **Modelo comercial sugerido:**
> - **Plan Base (Web App PWA + Tarjeta Gold/Personalizada + Firebase Nube):** Deja `INCLUIR_GOOGLE_WALLET: NO`. Queda lista sin trámites en Google Pay Console.
> - **Módulo Adicional (Google Wallet Nativo en Android):** Cambia a `INCLUIR_GOOGLE_WALLET: SI` para activar el paso adicional con `GOOGLE_WALLET_ISSUER_ID` y sincronización automática en tiempo real.

```markdown
Quiero replicar y personalizar el sistema completo de Tarjeta de Fidelización Digital & Admin PRO para un NUEVO NEGOCIO cliente.

### DATOS DEL NUEVO NEGOCIO (Llenar antes de enviar):
- Nombre del negocio: [EJ: Boutique Luna]
- Eslogan inicial: [EJ: Tu estilo, tu premio]
- ID corto sugerido para Firebase / Vercel (minúsculas y guiones): [EJ: fidelizacion-boutique-luna]
- Icono / Logo principal del cliente (ruta o imagen adjunta): [ADJUNTAR IMAGEN CUADRADA 1024x1024 O RUTA]
- Colores base de la tarjeta por defecto: [EJ: Negro #121214 y Dorado #f59e0b]
- Meta de sellos por defecto: [10]
- Bono por referido: [2]
- Premios por defecto: [20% de Descuento | Bono de regalo]
- País / Moneda por defecto: [Colombia / COP]
- ¿INCLUIR MÓDULO ADICIONAL DE GOOGLE WALLET?: [SI / NO]

---

### INSTRUCCIONES OBLIGATORIAS PARA EL AGENTE:

#### 1. Branding e Iconos PWA (Cero caché de marcas anteriores)
- Reemplaza los iconos en `public/`:
  - `public/kass-app-icon.jpg` (1024x1024)
  - `public/kass-icon-192.png` (192x192 PNG real)
  - `public/kass-icon-512.png` (512x512 PNG real)
  - Si `INCLUIR MÓDULO ADICIONAL DE GOOGLE WALLET` = `SI`, genera también `public/kass-wallet-logo-round.png` (`800x800` circular con fondo sólido/degradado sin esquinas cuadradas cortadas).
- Actualiza `public/manifest.json` (`short_name`, `name`, rutas PNG con `?v=1`), `public/admin-manifest.json` (`short_name: "<Negocio> Admin"`, `start_url: "/admin"`), `index.html` (`<title>`, `apple-mobile-web-app-title`), y `src/App.jsx` (`document.title` en `/admin`).
- Actualiza los textos iniciales por defecto en `server/firebaseStore.js` y `server/db.js` con el nombre, eslogan y premios del nuevo negocio (que luego el dueño podrá seguir editando libremente desde `/admin` -> **Mi página & Tarjeta**).

#### 2. Base de Datos Permanente en Firebase Cloud Firestore (NUNCA `/tmp` en producción)
- Usa `server/firebaseStore.js` + `server/store.js` (nunca SQLite `/tmp` en producción ni re-siembra de clientes ficticios: `SEED_DEMO_DATA=false`).
- Asegúrate de que `server/db.js` y `server/store.js` mantengan comillas simples estrictas en SQL (nunca comillas dobles en literales de SQL), saneamiento de `undefined -> null`, y cero imports sin usar en `server/analytics.js`.
- Crea el proyecto exclusivo en Firebase (`npx -y firebase-tools@latest projects:create <id-proyecto> --display-name "<Nombre Negocio>"`), actualiza `.firebaserc` y ejecuta `npx -y firebase-tools@latest deploy --only firestore:rules --project <id-proyecto>` para habilitar Cloud Firestore `(default)` y bloquear acceso directo cliente (`allow read, write: if false;` en `firestore.rules`).
- Mantén totalmente separada la vista cliente (`/`) de la vista admin (`/admin`):
  - En `/`: cero referencias a Firebase, bases de datos o respaldos; botón superior derecho etiquetado **"Cerrar sesión"**; búsqueda y registro rápido en 10s; promociones vigentes; descarga de tarjeta VIP e instructivo de instalación PWA para iOS y Android.
  - En `/admin`: login con PIN + cookie HMAC `HttpOnly`, indicador verde **Firebase Nube**, campana de **Notificaciones** para validar pagos de referidos pendientes antes de activar los +2 sellos, botón **Descargar Respaldo JSON**, búsqueda predictiva en **Marcar sello**, eliminación/edición de clientes protegida con PIN, gestor de **Promociones** (con compresión `compressImageFile`), **QR de unión** con botón **Copiar Link de Clientes**, y botón **Instalar App** para instalar el panel admin.

#### 3. Configuración Automática en Vercel
- Verifica `.gitignore` (incluyendo `.env`, `.env.local`, `.vercel`, `*firebase-adminsdk*.json`, `service-account*.json`).
- Pregúntame o ayúdame a descargar la llave privada Admin SDK de Firebase (`https://console.firebase.google.com/project/<id-proyecto>/settings/serviceaccounts/adminsdk`), y cuando te la entregue, cárgala automáticamente en Vercel CLI (`FIREBASE_SERVICE_ACCOUNT_JSON`, `AUTH_SECRET`, `SEED_DEMO_DATA=false`) sin imprimir secretos, haz `npm run build`, verifica importación serverless (`VERCEL=1`), despliega con `vercel --prod --yes` y comprueba `GET /api/settings` en producción.

#### 4. MÓDULO ADICIONAL: GOOGLE WALLET (Ejecutar SOLO si elegí `SI`)
- Si elegí **NO**: No configures variables de Google Wallet en Vercel. El botón de Google Wallet permanecerá oculto automáticamente y el sistema funcionará al 100% con la Web App PWA y tarjeta descargable VIP.
- Si elegí **SI**:
  1. Mantén `server/googleWallet.js` reutilizando `FIREBASE_SERVICE_ACCOUNT_JSON` (RS256) y usa la URL pública `${effectiveOrigin}/kass-wallet-logo-round.png`.
  2. Asegura sincronización automática en tiempo real (`syncCustomerGoogleWallet` al marcar sellos/canjear premios/editar cliente, y `syncGoogleWalletClass` al guardar diseño en `/admin`).
  3. Muestra el botón visual **"Añadir a Google Wallet"** (con el logo oficial) directamente debajo de la tarjeta del cliente en `CustomerCardView.jsx` (fuera del modal `WalletPassModal.jsx`, dejando ese modal solo para instalar la Web App PWA iOS/Android y descargar el pase VIP PNG).
  4. Guíame en estos 3 pasos de navegador para activar Google Wallet del cliente:
     - Habilitar `walletobjects.googleapis.com` **en el proyecto de Firebase del negocio**.
     - En Google Pay & Wallet Console (`https://pay.google.com/business/console`) ir a **API de Google Wallet -> Build your first pass**, completar **Perfil de Empresa** (subiendo `kass-wallet-logo-round.png`), hacer clic en **Solicitar** (*acceso de publicación*) y copiarme el **ID de entidad emisora (Issuer ID)**.
     - Si el emisor aún está en **Modo Demo** (*"Este pase solo se usa para realizar pruebas"*), agregar los correos de prueba en **API de Google Wallet -> Funciones adicionales -> Cuentas de prueba** hasta que Google apruebe el acceso de publicación en 2–3 días.
     - En **Usuarios -> Invitar a un usuario**, agregar el correo robot de Firebase (`firebase-adminsdk-...@<id-proyecto>.iam.gserviceaccount.com`) con rol **Desarrollador**.
  5. En cuanto te pase el **Issuer ID**, cárgalo en Vercel como `GOOGLE_WALLET_ISSUER_ID`, redespliega a producción y verifica `/api/customers/<codigo>/google-wallet` y la sincronización con `walletobjects.googleapis.com`.
```
