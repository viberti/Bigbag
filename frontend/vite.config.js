import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Versão da app, fonte de verdade no package.json, mostrada junto ao logo (verbatim
// — pode ter 4 partes). Estamos em fase BETA e re-baseámos para "0.0.90.x" (em vez
// de aproximar a 1.0): a major/minor ficam 0.0 e o contador útil é o 3.º segmento.
// Regra de incremento nesta fase:
//   4.º seg. (0.0.90.x) → correções e ajustes pequenos (bug fix, tweak de UI);
//   3.º seg. (0.0.x.0)  → funcionalidade nova (nova aba, novo endpoint, novo fluxo);
//   1.0.0.0 fica reservado para o marco de estabilização (longe).
// O PWA (autoUpdate) trata da cache; a versão é só informativa para o utilizador.
function versaoApp() {
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
}

// A app "Lista" tem HTML PRÓPRIO (lista/index.html) com o seu manifesto: o vite-plugin-pwa injeta o
// manifesto do BigBag em TODAS as páginas → aqui retira-se esse link da página da Lista (fica só o
// dela), senão o Chrome continuava a ver o BigBag ("já instalado").
const listaSemManifestoBigbag = {
  name: 'lista-sem-manifesto-bigbag',
  enforce: 'post',
  // no FIM do build (o HTML já tem tudo o que os outros plugins injetaram)
  generateBundle(_opts, bundle) {
    const pagina = bundle['lista/index.html'];
    if (pagina && pagina.type === 'asset') {
      pagina.source = String(pagina.source).replace(/<link rel="manifest" href="\/manifest\.webmanifest"[^>]*>/g, '');
    }
  },
};

export default defineConfig({
  build: { rollupOptions: { input: { main: 'index.html', lista: 'lista/index.html' } } },
  define: {
    __APP_VERSION__: JSON.stringify(versaoApp()),
  },
  plugins: [
    react(),
    listaSemManifestoBigbag,
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // O novo SW assume o controlo imediatamente (sem esperar fechar abas) e
        // limpa caches antigas — evita ficar preso numa versão antiga.
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        directoryIndex: null, // "/" não é index.html em todos os domínios (ver a regra das páginas)
        // Share Target (Android): o handler que intercepta o POST da partilha do
        // talão é injetado no topo do SW gerado (corre antes do routing do workbox).
        importScripts: ['share-target-sw.js'],
        // OpenCV.js (~9MB) não entra no precache (não pesa no arranque); é
        // carregado sob demanda e fica em cache só depois do 1.º uso.
        // As telas antigas e de administração (outras.jsx) também não: só se buscam quando se abrem.
        globIgnores: ['**/vendor/opencv.js', '**/{outras,App,Admin,Dashboard,Explorar,DiagScanner,styles}-*.{js,css}'],
        runtimeCaching: [
          {
            // Abrir o app: a página já guardada no telefone (abre logo, e sem rede), a CERTA para cada app. O BigBag e a Lista têm o
            // mesmo service worker: com o `navigateFallback` normal, lista.hal9klabs.com abria o BigBag a partir da 2.ª vez (2026-12-24).
            // /admin, /v1 e afins vão sempre à rede: os seus pacotes não estão no telefone, e a página guardada podia pedir um que já não existe.
            // Uma versão nova instala-se em fundo e aparece na abertura seguinte. (A função vai inteira para o sw.js: não usar nada de fora.)
            urlPattern: ({ request, url }) => request.mode === 'navigate' && !/^\/(api\/|health|(admin|dash|explorar|diag|v1)\/?$)/.test(url.pathname),
            handler: async ({ request, url }) => {
              const pagina = url.hostname.startsWith('lista.') || /^\/lista(\/|$)/.test(url.pathname) ? '/lista/index.html' : '/index.html';
              for (const nome of await caches.keys()) {
                if (!nome.includes('precache')) continue;
                const r = await (await caches.open(nome)).match(pagina, { ignoreSearch: true });
                if (r) return r;
              }
              return fetch(request);
            },
          },
          {
            // OpenCV.js: cache-first após o 1.º download (offline a partir daí).
            urlPattern: ({ url }) => url.pathname === '/vendor/opencv.js',
            handler: 'CacheFirst',
            options: {
              cacheName: 'opencv',
              expiration: { maxEntries: 1, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        name: 'Bigbag',
        short_name: 'Bigbag',
        description: 'Histórico de preços de compras',
        theme_color: '#0c3b32',
        background_color: '#06201d',
        display: 'standalone',
        start_url: '/',
        // Share Target: o Bigbag aparece no menu "partilhar" do Android (ex.: app
        // do LIDL a partilhar o talão como imagem). O SW intercepta este POST,
        // guarda o ficheiro e reencaminha para /?compartilhado=1, onde a app o lê
        // e o mete no fluxo de talões. (iOS/Safari não suporta — só Android/desktop.)
        // Aceita talão (imagem/PDF) E link de receita (title/text/url) — o SW distingue:
        // ficheiro → fluxo de talões; link → /?compartilhado=receita (importa a receita).
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'talao', accept: ['image/*', 'application/pdf'] }],
          },
        },
        // Ícone "Spotlight" (saco iluminado por holofote verde sobre fundo escuro).
        // SVG escalável + PNGs `any` (tile com cantos) + PNGs `maskable` (saco na
        // safe zone sobre fundo full-bleed, p/ o SO aplicar a sua máscara).
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/app-icons/bigbag-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/app-icons/bigbag-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/app-icons/bigbag-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/app-icons/bigbag-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // Em produção o Apache faz proxy /api -> 4200; em dev, o Vite trata.
  server: { proxy: { '/api': 'http://127.0.0.1:4200' } },
});
