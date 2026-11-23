// Copia la app web (../deploy) a www/, que es lo que Capacitor mete dentro de la app de iPhone.
// No cambia index.html: las huellas de seguridad (CSP) siguen valiendo. Solo deja fuera los archivos de configuración de servidores web.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '..', '..', 'deploy'), dst = join(here, '..', 'www');
const SKIP = new Set(['vercel.json', '_headers', '.htaccess', 'nginx.conf.example', 'nginx-headers.conf', 'staticwebapp.config.json', 'web.config', 'LEEME.md', 'README_DEPLOY.md']);
rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src)) if (!SKIP.has(f)) cpSync(join(src, f), join(dst, f), { recursive: true });
console.log('www/ listo:', readdirSync(dst).join(', '));
