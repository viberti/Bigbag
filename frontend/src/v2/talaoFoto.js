// Prepara a foto do talão NO TELEFONE, antes de enviar (2026-12-19, Conceito §4.9):
//   1. acha o talão e recorta-o da foto ORIGINAL — antes reduzia-se a foto toda a 1100 px e o talão,
//      que ocupa ~1/3 da largura, chegava ao servidor com ~400 px;
//   2. lê o QR fiscal (loja, dia, nº e total exatos), sem IA;
//   3. diz se o talão parece cortado, para pedir outra foto na hora.
// Nunca impede o envio: qualquer falha devolve o ficheiro como veio.
import { localizarTalao, LARGURA_MINI } from './talaoRecorte.js';
import { lerQrFiscal } from '../../../backend/src/normaliza/qrFiscal.js';

const LARGURA_ENVIO = 1100;   // talão recortado
const LARGURA_INTEIRA = 1600; // foto sem recorte: mais larga, para o talão dentro dela ficar legível
const LARGURA_CAPTURA = 1500; // abaixo disto é captura de ecrã ou imagem já tratada: não se corta
const ALTURA_ENVIO = 3000;   // talões compridos: com 2600 perdiam largura
const PROPORCAO_DIGITAL = 2.3; // mais comprida do que qualquer foto: talão digital partilhado (Lidl Plus). Vai no
                               // tamanho original, porque o servidor lê-o letra a letra, sem IA (talaoImagem.js)
const LARGURA_QR = 2400;     // o QR lê-se na resolução da câmara, não na reduzida
const MS_QR = 2500;

function desenhar(bitmap, sx, sy, sw, sh, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

export async function lerQr(canvas) {
  try {
    if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
      for (const b of await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(canvas)) {
        const q = lerQrFiscal(b.rawValue);
        if (q) return q.texto;
      }
      return null; // o leitor do aparelho é melhor que o nosso: se não viu, não há
    }
  } catch { /* sem leitor do aparelho → o nosso */ }
  try {
    const [{ BrowserQRCodeReader }, { DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
    const leitor = new BrowserQRCodeReader(new Map([[DecodeHintType.TRY_HARDER, true]]));
    // por pedaços com sobreposição, de baixo para cima (o QR costuma fechar o talão): numa imagem
    // muito alta este leitor salta linhas e não o vê. Primeiro a meia escala: é mais rápido, e com
    // um QR muito grande este leitor falha à escala inteira.
    const { width: w, height: h } = canvas; const alto = Math.min(h, Math.round(w * 1.1));
    for (const esc of [0.5, 1]) {
      for (let y = h - alto; ; y = Math.max(0, y - Math.round(alto * 0.5))) {
        try {
          const q = lerQrFiscal(leitor.decodeFromCanvas(desenhar(canvas, 0, y, w, alto, w * esc, alto * esc)).getText());
          if (q) return q.texto;
        } catch { /* não está neste pedaço */ }
        await new Promise((r) => { setTimeout(r, 0); }); // deixa o ecrã respirar e o prazo contar
        if (y === 0) break;
      }
    }
    return null;
  } catch { return null; }
}

const comPrazo = (p, ms) => Promise.race([p, new Promise((r) => { setTimeout(() => r(null), ms); })]);

// → { file, qr: texto|null, cortada: bool }
export async function prepararFoto(file) {
  const tal = { file, qr: null, cortada: false };
  if (!file || !/^image\//.test(file.type) || file.type === 'image/gif') return tal;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width: W, height: H } = bitmap;
    const mini = desenhar(bitmap, 0, 0, W, H, LARGURA_MINI, (LARGURA_MINI * H) / W);
    const digital = H / W > PROPORCAO_DIGITAL;
    const a = digital || W < LARGURA_CAPTURA ? null : localizarTalao(mini.getContext('2d').getImageData(0, 0, mini.width, mini.height).data, mini.width, mini.height);
    const cortou = !!a && a.w < 1;
    const r = { x: cortou ? a.x * W : 0, y: 0, w: cortou ? a.w * W : W, h: H };

    const eq = Math.min(1, LARGURA_QR / r.w);
    const grande = desenhar(bitmap, r.x, r.y, r.w, r.h, r.w * eq, r.h * eq);
    const qr = await comPrazo(lerQr(grande), MS_QR);

    const e = Math.min(1, (cortou ? LARGURA_ENVIO : LARGURA_INTEIRA) / r.w, digital ? 1 : ALTURA_ENVIO / r.h);
    const final = e === eq ? grande : desenhar(bitmap, r.x, r.y, r.w, r.h, r.w * e, r.h * e);
    const blob = await new Promise((ok) => { final.toBlob(ok, 'image/jpeg', 0.8); });
    const nome = `${String(file.name || 'talao').replace(/\.\w+$/, '')}.jpg`;
    // sem recorte e sem ganho de tamanho (ex.: imagem do Lidl Plus já pequena) → fica o original
    const usar = blob && (cortou || (digital && e === 1 && file.size < 1_500_000 ? false : blob.size < file.size));
    return {
      file: usar ? new File([blob], nome, { type: 'image/jpeg' }) : file,
      qr,
      // QR lido → o talão está inteiro até ao fim. Sem QR e com texto até à borda → falta o fim.
      cortada: !qr && !!a?.tocaFundo,
    };
  } catch {
    return tal;
  } finally {
    bitmap?.close?.();
  }
}
