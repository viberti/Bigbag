import React from 'react';
import { createRoot } from 'react-dom/client';
import AppV2, { RemediosApp } from './v2/AppV2.jsx';
import './base.css';

// Entrada do BigBag que se usa todos os dias (main.jsx escolhe). A versão antiga e as telas de administração
// vivem em outras.jsx, num pacote à parte que este nunca descarrega.
// /callback é legado do antigo login OIDC (Zitadel removido) → só redireciona p/ a raiz.
const caminho = window.location.pathname.replace(/\/+$/, '');
if (caminho === '/callback') {
  window.location.replace('/');
} else {
  const Pagina = caminho === '/remedios' ? RemediosApp : AppV2; // /remedios: utilidade pública, sem login
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Pagina />
    </React.StrictMode>,
  );
}
