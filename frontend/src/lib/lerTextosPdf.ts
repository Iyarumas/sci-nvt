import type { TextoPdf } from '../utils/escalaPdfLeitura';

const MAX_PAGINAS = 6;

/** Textos do PDF com a posição na página. As páginas seguintes continuam para baixo da anterior. */
export async function lerTextosPdf(dados: ArrayBuffer): Promise<TextoPdf[]> {
  const { default: pdfjsLib } = await import('./pdfjs-setup');
  const tarefa = pdfjsLib.getDocument({ data: new Uint8Array(dados) });
  try {
    const doc = await tarefa.promise;
    const textos: TextoPdf[] = [];
    let topo = 0;
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGINAS); n++) {
      const pagina = await doc.getPage(n);
      const { height } = pagina.getViewport({ scale: 1 });
      const conteudo = await pagina.getTextContent();
      for (const item of conteudo.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const [, , c, d, x, y] = item.transform as number[];
        textos.push({ pagina: n, texto: item.str, x, y: topo + height - y, largura: item.width, altura: Math.hypot(c, d) || item.height || 1 });
      }
      topo += height;
    }
    return textos;
  } finally {
    await tarefa.destroy();
  }
}
