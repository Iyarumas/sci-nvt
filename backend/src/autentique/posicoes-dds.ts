import type { PosicaoAutentique } from './autentique-api.service';

/**
 * Onde a assinatura e a data de cada pessoa caem na lista de presença do DDS. A folha da empresa muda de
 * tamanho, então quem gera o PDF (frontend/src/services/ddsPdfService.ts) manda a página e o topo da linha
 * de cada um; as colunas são fixas e têm de acompanhar LISTA_DDS.colunas de lá.
 * Medidas em pontos, a partir do topo da A4. A tinta da assinatura fica centralizada na linha (mesma conta do
 * PTR-BA e do TAF); a data usa o deslocamento medido numa troca assinada, na escala 1, em que sai por inteiro
 * ("18 de dezembro de 2026" ocupa uns 120 pontos). (A conferir no sandbox.)
 */
const PAGINA = { largura: 595.28, altura: 841.89 };
const ALTURA_LINHA = 41.5;
const COLUNA_DATA = 324;
const COLUNA_ASSINATURA = 454;

export interface LinhaAssinaturaDds {
  id: string;
  pagina: number;
  topo: number;
}

const pct = (valor: number, total: number) => (Math.round((valor / total) * 10000) / 100).toString();

/** Confere o que veio do navegador: uma linha por pessoa, dentro da página. */
export function validarLinhasDds(valor: unknown): LinhaAssinaturaDds[] {
  if (!Array.isArray(valor)) return [];
  const linhas = new Map<string, LinhaAssinaturaDds>();
  for (const item of valor) {
    const id = String((item as Partial<LinhaAssinaturaDds>)?.id ?? '');
    const pagina = Number((item as Partial<LinhaAssinaturaDds>)?.pagina);
    const topo = Number((item as Partial<LinhaAssinaturaDds>)?.topo);
    if (!id || linhas.has(id)) continue;
    if (!Number.isInteger(pagina) || pagina < 1 || pagina > 60) continue;
    if (!Number.isFinite(topo) || topo < 0 || topo > PAGINA.altura - ALTURA_LINHA) continue;
    linhas.set(id, { id, pagina, topo });
  }
  return [...linhas.values()];
}

export function posicoesDds(linha: LinhaAssinaturaDds): PosicaoAutentique[] {
  const campo = (x: number, y: number, scale: number, element: PosicaoAutentique['element']): PosicaoAutentique =>
    ({ x: pct(x, PAGINA.largura), y: pct(y, PAGINA.altura), z: linha.pagina, angle: 0, scale, element });
  return [
    campo(COLUNA_ASSINATURA + 8.6, linha.topo - 2.8, 0.75, 'SIGNATURE'),
    campo(COLUNA_DATA - 1, linha.topo + 5.4, 1, 'DATE'),
  ];
}
