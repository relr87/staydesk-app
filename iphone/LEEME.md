# StayDesk para iPhone

La misma app de `deploy/` dentro de una app nativa de iPhone, hecha con [Capacitor](https://capacitorjs.com) 7.
Identificador: `com.staydeskhotel.app` (el mismo que la app de Android). Nombre en la pantalla: **StayDesk**.

## Qué trae
- La app completa (todas las mejoras de `deploy/`), que abre sin Internet y se sincroniza con el servidor del hotel.
- Ícono y pantalla de carga con el logo de StayDesk.
- Permisos de cámara y fotos (para Objetos perdidos y mantenimiento), con su explicación en español e inglés.

## Compilar en la Mac (la primera vez)
Necesitas macOS con **Xcode 16** o más nuevo y **Node 20** o más nuevo.

```bash
cd iphone
npm install
npm run sync      # copia ../deploy a www/ y la mete en el proyecto de Xcode
npm run open      # abre ios/App/App.xcodeproj en Xcode
```

En Xcode: elige el destino (un simulador de iPhone o tu iPhone conectado) y pulsa ▶. Para tu iPhone físico,
en **Signing & Capabilities** elige tu equipo (Team); con tu Apple ID gratis sirve para probar 7 días.

## Cada vez que cambie la app web
```bash
cd iphone && npm run sync
```
y vuelve a compilar en Xcode. No edites `www/` ni `ios/App/App/public/`: se rehacen desde `deploy/`.

## Conectar el iPhone al servidor del hotel
Dentro de la app no se abren los enlaces de invitación de la web. En **Usuarios → Mi hotel → Servidor del hotel**,
pega el enlace de invitación completo en «Código de conexión»: la dirección, la clave y el código se llenan solos.

## Para publicar (TestFlight / App Store)
Hace falta la cuenta de Apple Developer (99 USD al año). En Xcode: **Product → Archive → Distribute App**.
