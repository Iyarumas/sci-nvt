import type { PosicaoAutentique } from './autentique-api.service';

/**
 * Onde a assinatura e a data de cada pessoa caem na lista de presença do DDS. A folha da empresa muda de
 * tamanho, então quem gera o PDF (frontend/src/services/ddsPdfService.ts) manda a página e o topo da linha
 * de cada um; as colunas são fixas e têm de acompanhar LISTA_DDS.colunas de lá.
 * Medidas em pontos, a partir do topo da A4, conferidas num DDS assinado no sandbox em 30/12/2026:
 * - assinatura (escala 0,75): a tinta começa sempre 18,8 pontos à direita do x, seja qual for o nome. O x fica antes
 *   da coluna para a tinta começar em 459 e sobrar espaço (o nome mais largo visto ocupou 101 dos 119 pontos);
 * - data (campo SIGN_DATE): começa 4,5 pontos à direita do x e a base da letra fica 10,5 abaixo do y, alinhada com o texto da linha.
 */
const PAGINA = { largura: 595.28, altura: 841.89 };
const ALTURA_LINHA = 41.5;
const COLUNA_DATA = 324;
const COLUNA_ASSINATURA = 454;
/** Por extenso e numa linha só, na mesma letra da folha. Com largura 100 o Autentique corta a data; com 125 já cabe. */
const CAMPO_DATA = {
  width: 170,
  height: 20,
  display_format: 'WRITTEN' as const,
  typography: { font_family: 'ARIMO' as const, font_size: 10, alignment: 'LEFT' as const },
};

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
    campo(COLUNA_ASSINATURA - 13.8, linha.topo - 0.8, 0.75, 'SIGNATURE'),
    { ...campo(COLUNA_DATA + 0.5, linha.topo + 14, 1, 'SIGN_DATE'), options: { sign_date: CAMPO_DATA } },
  ];
}
