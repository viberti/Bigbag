import React from 'react';
import { createRoot } from 'react-dom/client';

// Telas que não são o app do dia a dia: cada uma no seu pacote, buscado só quando se abre. Ficam FORA do que o
// service worker guarda no telefone (vite.config.js: ANTIGAS e o filtro das páginas), logo precisam de internet.
const PAGINAS = {
  '/admin': () => import('./Admin.jsx'),       // operador
  '/dash': () => import('./Dashboard.jsx'),    // gestão
  '/explorar': () => import('./Explorar.jsx'), // comprador
  '/diag': () => import('./DiagScanner.jsx'),  // diagnóstico da câmera
  '/v1': () => import('./App.jsx'),            // app ANTIGO congelado
};
PAGINAS[window.location.pathname.replace(/\/+$/, '')]().then(({ default: Pagina }) => {
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Pagina />
    </React.StrictMode>,
  );
});
