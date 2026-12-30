import type { PDFFont, PDFPage } from 'pdf-lib';
import { SITUACOES_DDS, type FolhaDds, type PessoaDds } from '../utils/ddsLista';

/**
 * DDS pronto para assinar: a folha da empresa seguida da lista de presença no mesmo modelo
 * (MMS.BR.ST.FOR.009). O cabeçalho das páginas da lista é copiado da própria folha.
 * Medidas em pontos, a partir do topo da página A4. Embaixo sobra o espaço do selo do Autentique.
 * A coluna DATA tem a largura da data por extenso que o Autentique escreve ("18 de dezembro de 2026").
 * Mudou coluna ou altura aqui, mude em backend/src/autentique/posicoes-dds.ts.
 */
export const LISTA_DDS = {
  topo: 95,
  alturaTitulo: 16,
  alturaLinha: 41.5,
  linhasPorPagina: 16,
  /** Nº, NOME, CARGO, DATA, ASSINATURA e o fim da tabela. */
  colunas: [45, 75, 272, 324, 454, 578],
};

/** Página e altura da linha de quem assina: é por aqui que o servidor põe a assinatura e a data (posicoes-dds.ts). */
export function linhasAssinaturaDds(paginasDaFolha: number, pessoas: PessoaDds[]): { id: string; pagina: number; topo: number }[] {
  const { topo, alturaTitulo, alturaLinha, linhasPorPagina } = LISTA_DDS;
  return pessoas.flatMap((p, i) => (p.situacao !== 'assina' ? [] : [{
    id: p.id,
    pagina: paginasDaFolha + Math.floor(i / linhasPorPagina) + 1,
    topo: topo + alturaTitulo + (i % linhasPorPagina) * alturaLinha,
  }]));
}
const FIM_CABECALHO = 84;

/**
 * Bordas do cabeçalho do modelo MMS.BR.ST.FOR.009. Na folha da empresa a linha de baixo foi desenhada à mão, torta e
 * passando do quadro, e o logo cobre um pedaço da de cima: o sistema apaga as bordas e desenha outras, retas.
 * `pagina` é onde fica a palavra PÁGINA nesse modelo; fora dali é outro cabeçalho, que fica como veio.
 */
const CABECALHO = {
  pagina: { x: 537.5, y: 63.5, largura: 31.2 },
  esquerda: 45, logo: 139, codigo: 478.7, revisao: 528.3, direita: 578,
  topo: 28.3, meio: 54.3, fim: 80.7,
};

/** Quanto o cabeçalho da folha está deslocado em relação ao modelo, ou null se for outro cabeçalho. */
export function deslocamentoCabecalhoDds(rotulo: FolhaDds['rotuloPagina']): { x: number; y: number } | null {
  const { pagina } = CABECALHO;
  const x = rotulo.x - pagina.x;
  const y = rotulo.y - pagina.y;
  return Math.abs(x) <= 8 && Math.abs(y) <= 8 && Math.abs(rotulo.largura - pagina.largura) <= 1.5 ? { x, y } : null;
}

export async function gerarPdfDds(folhaPdf: ArrayBuffer, folha: FolhaDds, pessoas: PessoaDds[]): Promise<Uint8Array<ArrayBuffer>> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const origem = await PDFDocument.load(folhaPdf);
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const preto = rgb(0, 0, 0);

  const { width, height } = origem.getPage(0).getSize();
  const cabecalho = await doc.embedPage(origem.getPage(0), { left: 0, right: width, bottom: height - FIM_CABECALHO, top: height });
  for (const pagina of await doc.copyPages(origem, Array.from({ length: folha.paginas }, (_, i) => i))) doc.addPage(pagina);

  const escrever = (pagina: PDFPage, texto: string, x: number, y: number, fonte: PDFFont, tamanho = 10.5) =>
    pagina.drawText(texto, { x, y: height - y, size: tamanho, font: fonte, color: preto });
  const linha = (pagina: PDFPage, x1: number, y1: number, x2: number, y2: number) =>
    pagina.drawLine({ start: { x: x1, y: height - y1 }, end: { x: x2, y: height - y2 }, thickness: 0.6, color: preto });

  const [xNumero, xNome, xCargo, xData, xAssinatura, xFim] = LISTA_DDS.colunas;
  const folga = 5;
  // Um tamanho só para todos os nomes e outro para todos os cargos: o do mais comprido que ainda cabe.
  const tamanhoComum = (textos: string[], fonte: PDFFont, largura: number, maximo = 10.5) =>
    textos.reduce((menor, t) => Math.min(menor, (largura / fonte.widthOfTextAtSize(t, 1)) || maximo), maximo);
  const larguraNome = xCargo - xNome - folga * 2;
  const larguraCargo = xData - xCargo - folga * 2;
  const nomes = pessoas.map(p => p.nome.toLocaleUpperCase('pt-BR'));
  // Quem foi digitado à mão não encolhe o resto da lista: se não couber, só ele fica menor.
  const doEfetivo = pessoas.filter(p => !p.incluida);
  const tamanhoNome = tamanhoComum(doEfetivo.map(p => p.nome.toLocaleUpperCase('pt-BR')), normal, larguraNome);
  const tamanhoCargo = tamanhoComum(doEfetivo.map(p => p.cargo), negrito, larguraCargo);
  const substituto = pessoas.some(p => p.cargo.endsWith('*'));
  for (let inicio = 0; inicio < pessoas.length; inicio += LISTA_DDS.linhasPorPagina) {
    const grupo = pessoas.slice(inicio, inicio + LISTA_DDS.linhasPorPagina);
    const pagina = doc.addPage([width, height]);
    pagina.drawPage(cabecalho, { x: 0, y: height - FIM_CABECALHO });

    const corpo = LISTA_DDS.topo + LISTA_DDS.alturaTitulo;
    const fim = corpo + grupo.length * LISTA_DDS.alturaLinha;
    const base = LISTA_DDS.topo + 11.5;
    escrever(pagina, 'Nº', xNumero + folga, base, negrito);
    escrever(pagina, 'NOME LEGÍVEL', xNome + folga, base, negrito);
    escrever(pagina, 'CARGO', xCargo + folga, base, negrito);
    escrever(pagina, 'DATA', xData + folga, base, negrito);
    escrever(pagina, 'ASSINATURA', xAssinatura + folga, base, negrito);

    linha(pagina, xNumero, LISTA_DDS.topo, xFim, LISTA_DDS.topo);
    for (const x of [xNumero, xNome, xCargo, xData, xFim]) linha(pagina, x, LISTA_DDS.topo, x, fim);
    linha(pagina, xAssinatura, LISTA_DDS.topo, xAssinatura, corpo);
    linha(pagina, xNumero, corpo, xFim, corpo);

    grupo.forEach((pessoa, i) => {
      const topo = corpo + i * LISTA_DDS.alturaLinha;
      const texto = topo + LISTA_DDS.alturaLinha / 2 + 3.7;
      escrever(pagina, String(inicio + i + 1).padStart(2, '0'), xNumero + folga, texto, negrito);
      escrever(pagina, nomes[inicio + i], xNome + folga, texto, normal, tamanhoComum([nomes[inicio + i]], normal, larguraNome, tamanhoNome));
      escrever(pagina, pessoa.cargo, xCargo + folga, texto, negrito, tamanhoComum([pessoa.cargo], negrito, larguraCargo, tamanhoCargo));
      const aviso = SITUACOES_DDS.find(s => s.value === pessoa.situacao)?.noPdf;
      // Quem está fora ocupa DATA e ASSINATURA juntas, como na folha preenchida à mão.
      if (aviso) escrever(pagina, aviso, xData + folga, texto, negrito);
      else linha(pagina, xAssinatura, topo, xAssinatura, topo + LISTA_DDS.alturaLinha);
      linha(pagina, xNumero, topo + LISTA_DDS.alturaLinha, xFim, topo + LISTA_DDS.alturaLinha);
    });
    if (substituto && inicio + LISTA_DDS.linhasPorPagina >= pessoas.length) {
      escrever(pagina, '*Substituto', xNumero + folga, fim + 13, negrito, 9);
    }
  }

  // A folha vem com a contagem da empresa ("1 de 5"); o documento montado recebe a dele.
  const { x, y, largura } = folha.rotuloPagina;
  const paginas = doc.getPages();
  const desloca = deslocamentoCabecalhoDds(folha.rotuloPagina);
  const arrumarBordas = (pagina: PDFPage, d: { x: number; y: number }) => {
    const c = CABECALHO;
    const apagar = (x1: number, y1: number, x2: number, y2: number) =>
      pagina.drawRectangle({ x: x1 + d.x, y: height - y2 - d.y, width: x2 - x1, height: y2 - y1, color: rgb(1, 1, 1) });
    const borda = (x1: number, y1: number, x2: number, y2: number) => linha(pagina, x1 + d.x, y1 + d.y, x2 + d.x, y2 + d.y);
    apagar(c.esquerda - 3, c.topo - 2, c.direita + 3, c.topo + 0.5);
    apagar(c.esquerda - 3, c.fim - 2, c.direita + 3, c.fim + 3);
    apagar(c.codigo - 1, c.meio - 0.8, c.direita + 1, c.meio + 0.8);
    for (const x of [c.esquerda, c.logo, c.codigo, c.direita]) apagar(x - 1, c.topo, x + 1, c.fim);
    apagar(c.revisao - 1, c.meio, c.revisao + 1, c.fim);

    borda(c.esquerda, c.topo, c.direita, c.topo);
    borda(c.esquerda, c.fim, c.direita, c.fim);
    borda(c.codigo, c.meio, c.direita, c.meio);
    for (const x of [c.esquerda, c.logo, c.codigo, c.direita]) borda(x, c.topo, x, c.fim);
    borda(c.revisao, c.meio, c.revisao, c.fim);
  };
  paginas.forEach((pagina, i) => {
    const numero = `${i + 1} de ${paginas.length}`;
    pagina.drawRectangle({ x: x - 4, y: height - y - 15.3, width: largura + 8, height: 12.5, color: rgb(1, 1, 1) });
    pagina.drawText(numero, { x: x + largura / 2 - normal.widthOfTextAtSize(numero, 9) / 2, y: height - y - 13.3, size: 9, font: normal, color: preto });
    if (desloca) arrumarBordas(pagina, desloca);
  });
  return new Uint8Array(await doc.save());
}
