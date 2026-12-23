// No mercado a tela não apaga (2026-12-23). O sistema larga o pedido quando se sai do app: volta a pedir-se ao regressar.
// Telefone sem isto, ou com pouca bateria: recusa, e tudo o resto funciona igual.
import { useEffect } from 'react';
export function useTelaAcesa(ligada) {
  useEffect(() => {
    if (!ligada || !navigator.wakeLock) return undefined;
    let trava = null, fora = false;
    const pedir = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const nova = await navigator.wakeLock.request('screen'); if (fora) nova.release(); else trava = nova; } catch { /* recusado */ }
    };
    pedir(); document.addEventListener('visibilitychange', pedir);
    return () => { fora = true; document.removeEventListener('visibilitychange', pedir); trava?.release().catch(() => {}); };
  }, [ligada]);
}
