import { LOCAIS_FAXINA, RESPONSABILIDADES_MENSAIS } from '../types/escalaMensal';

/**
 * Leitura da "Escala de Serviço" mensal em PDF (viaturas, conservação e escala de rádio). Trabalha só com o
 * texto do PDF e a posição dele na página; quem confere com o cadastro é escalaPdfConferencia.
 */

/** Pedaço de texto na página: x da esquerda para a direita, y de cima para baixo. */
export interface TextoPdf {
  texto: string;
  x: number;
  y: number;
  largura: number;
  altura: number;
  /** Página do PDF, a partir de 1. */
  pagina?: number;
}

export type VagaEscala = 'crs.BaMc' | 'crs.BaLr' | 'crs.Ba2-1' | 'crs.Ba2-2' | 'cciF2.BaMc' | 'cciF2.BaCe' | 'cciF2.Ba2' | 'cciF3.BaMc' | 'cciF3.Ba2-1' | 'cciF3.Ba2-2';

export interface NoiteRadioLida {
  /** Dia do mês do plantão. */
  dia: number;
  mes: number;
  horarios: { inicio: string; fim: string; nome: string }[];
}

export interface EscalaLida {
  mes: number;
  ano: number;
  horarioInicio: string;
  vagas: Partial<Record<VagaEscala, string>>;
  /** Quem a escala diz que está de férias. */
  ferias: string[];
  conservacao: { local: string; nome: string }[];
  responsabilidades: { descricao: string; nome: string }[];
  radio: NoiteRadioLida[];
}

export class EscalaPdfIlegivel extends Error {}

const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

const VAGAS: Record<'F2' | 'F3' | 'CRS', Record<string, VagaEscala>> = {
  F2: { MC: 'cciF2.BaMc', CE: 'cciF2.BaCe', BA: 'cciF2.Ba2', BA1: 'cciF2.Ba2' },
  F3: { MC: 'cciF3.BaMc', BA1: 'cciF3.Ba2-1', BA2: 'cciF3.Ba2-2' },
  CRS: { MC: 'crs.BaMc', LR: 'crs.BaLr', RE1: 'crs.Ba2-1', RE2: 'crs.Ba2-2' },
};

export function semAcento(valor: string): string {
  return valor.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

const letras = (valor: string) => semAcento(valor).replace(/[^A-Z0-9]/g, '');

const LOCAIS_CONHECIDOS: { chave: string; local?: string; responsabilidade?: string }[] = [
  ...LOCAIS_FAXINA.map(local => ({ chave: letras(local), local: local as string })),
  { chave: 'ABASTECIMENTOEPRA', responsabilidade: RESPONSABILIDADES_MENSAIS[0] },
  { chave: 'ABASTECIMENTORTI', responsabilidade: RESPONSABILIDADES_MENSAIS[1] },
];

/** Junta os pedaços vizinhos da mesma linha (o PDF pode trazer palavra por palavra ou letra por letra). */
export function juntarTextos(itens: TextoPdf[]): TextoPdf[] {
  const ordenados = itens.filter(i => i.texto.trim()).sort((a, b) => a.y - b.y);
  const linhas: TextoPdf[][] = [];
  for (const item of ordenados) {
    const linha = linhas.at(-1);
    if (linha && Math.abs(linha[0].y - item.y) <= Math.min(linha[0].altura, item.altura) * 0.25) linha.push(item);
    else linhas.push([item]);
  }
  return linhas.flatMap(linha => {
    const juntos: TextoPdf[] = [];
    for (const item of linha.sort((a, b) => a.x - b.x)) {
      const anterior = juntos.at(-1);
      const vao = anterior ? item.x - (anterior.x + anterior.largura) : Infinity;
      if (!anterior || vao > item.altura * 0.75) {
        juntos.push({ ...item });
        continue;
      }
      const espaco = vao > item.altura * 0.12 && !anterior.texto.endsWith(' ') && !item.texto.startsWith(' ');
      anterior.texto += (espaco ? ' ' : '') + item.texto;
      anterior.largura = item.x + item.largura - anterior.x;
      anterior.altura = Math.max(anterior.altura, item.altura);
    }
    return juntos.map(t => ({ ...t, texto: t.texto.replace(/\s+/g, ' ').trim() }));
  });
}

const limparNome = (texto: string) => texto.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
const centro = (t: TextoPdf) => t.x + t.largura / 2;

function lerViaturas(textos: TextoPdf[], ate: number) {
  const vagas: EscalaLida['vagas'] = {};
  let notas = '';
  const titulos = textos
    .map(t => ({ t, viatura: letras(t.texto).match(/^VIATURA(?:CCI)?(F2|F3|CRS)$/)?.[1] as keyof typeof VAGAS | undefined }))
    .filter((v): v is { t: TextoPdf; viatura: keyof typeof VAGAS } => !!v.viatura)
    .sort((a, b) => a.t.x - b.t.x);

  titulos.forEach(({ t, viatura }, i) => {
    const fim = titulos[i + 1]?.t.x ?? Infinity;
    const daViatura = textos.filter(x => x.y > t.y + t.altura * 0.5 && x.y < ate && x.x >= t.x - t.altura && x.x < fim - t.altura);
    const margem = daViatura.filter(x => Math.abs(x.x - t.x) < t.altura * 2);
    // "RE 1" pode vir quebrado em duas linhas ("RE" e "1" logo abaixo).
    const numeros = new Set<TextoPdf>();
    const funcoes = margem.map(x => {
      const numero = /^(RE|BA)$/.test(letras(x.texto))
        && margem.find(n => /^\d$/.test(n.texto) && n.y > x.y && n.y - x.y < x.altura * 2 && Math.abs(n.x - x.x) < x.altura);
      if (!numero) return x;
      numeros.add(numero);
      return { ...x, texto: `${x.texto}${numero.texto}` };
    }).filter(x => VAGAS[viatura][letras(x.texto)]);
    const resto = daViatura.filter(x => !numeros.has(x) && !funcoes.some(f => f.x === x.x && f.y === x.y));
    // O nome da função vem em maiúsculas com o cargo entre parênteses; o que vem abaixo dele é observação.
    const nomes = resto
      .map(x => ({ x, nome: x.texto.match(/^([\p{Lu}][\p{Lu}\s.'’-]*?)\s*(?:\([^)]*\))?$/u)?.[1] }))
      .filter((n): n is { x: TextoPdf; nome: string } => !!n.nome);
    for (const funcao of funcoes) {
      const maisPerto = nomes
        .map(n => ({ ...n, distancia: Math.abs(n.x.y - funcao.y) }))
        .filter(n => n.distancia < funcao.altura * 1.1)
        .sort((a, b) => a.distancia - b.distancia)[0];
      if (maisPerto) vagas[VAGAS[viatura][letras(funcao.texto)]] = limparNome(maisPerto.nome);
    }
    notas += ` ${resto.map(x => x.texto).join(' ')} |`;
  });
  return { vagas, notas, encontradas: titulos.length };
}

function lerConservacao(textos: TextoPdf[], de: number, ate: number) {
  const conservacao: EscalaLida['conservacao'] = [];
  const responsabilidades: EscalaLida['responsabilidades'] = [];
  const colunas: TextoPdf[][] = [];
  for (const t of textos.filter(x => x.y > de && x.y < ate).sort((a, b) => a.x - b.x)) {
    const coluna = colunas.find(c => Math.abs(c[0].x - t.x) < t.altura);
    if (coluna) coluna.push(t);
    else colunas.push([t]);
  }
  for (const coluna of colunas) {
    let rotulo = '';
    for (const t of coluna.sort((a, b) => a.y - b.y)) {
      const conhecido = LOCAIS_CONHECIDOS.find(l => l.chave === letras(rotulo));
      const continua = LOCAIS_CONHECIDOS.some(l => l.chave.startsWith(letras(`${rotulo}${t.texto}`)));
      if (conhecido && !continua) {
        const nome = limparNome(t.texto);
        if (conhecido.local) conservacao.push({ local: conhecido.local, nome });
        else responsabilidades.push({ descricao: conhecido.responsabilidade as string, nome });
        rotulo = '';
      } else {
        rotulo = continua ? `${rotulo} ${t.texto}`.trim() : t.texto;
      }
    }
  }
  const ordem = LOCAIS_FAXINA as readonly string[];
  conservacao.sort((a, b) => ordem.indexOf(a.local) - ordem.indexOf(b.local));
  return { conservacao, responsabilidades };
}

function lerRadio(textos: TextoPdf[], de: number): NoiteRadioLida[] {
  const abaixo = textos.filter(t => t.y > de);
  const datas = abaixo
    .map(t => ({ t, m: t.texto.match(/^(\d{2})\/(\d{2})(?!\d)/) }))
    .filter((d): d is { t: TextoPdf; m: RegExpMatchArray } => !!d.m);
  const horas = abaixo
    .map(t => ({ t, m: t.texto.match(/^(\d{2}):(\d{2})\s*[-–—−]\s*(\d{2}):(\d{2})$/) }))
    .filter((h): h is { t: TextoPdf; m: RegExpMatchArray } => !!h.m);

  const blocos: { y: number; datas: typeof datas }[] = [];
  for (const d of datas.sort((a, b) => a.t.y - b.t.y)) {
    const bloco = blocos.at(-1);
    if (bloco && Math.abs(bloco.y - d.t.y) < d.t.altura) bloco.datas.push(d);
    else blocos.push({ y: d.t.y, datas: [d] });
  }

  return blocos.flatMap((bloco, i) => {
    const fim = blocos[i + 1]?.y ?? Infinity;
    const linhas = horas.filter(h => h.t.y > bloco.y && h.t.y < fim).sort((a, b) => a.t.y - b.t.y);
    const colunas = bloco.datas.sort((a, b) => a.t.x - b.t.x);
    const usados = new Set<TextoPdf>([...linhas.map(l => l.t), ...colunas.map(c => c.t)]);
    const celulas = abaixo.filter(t => t.y > bloco.y && t.y < fim && !usados.has(t));
    return colunas.map(({ t, m }) => ({
      dia: Number(m[1]),
      mes: Number(m[2]),
      horarios: linhas.map(linha => {
        const celula = celulas.find(c => {
          if (Math.abs(c.y - linha.t.y) > linha.t.altura * 0.8) return false;
          const perto = colunas.reduce((a, b) => (Math.abs(centro(b.t) - centro(c)) < Math.abs(centro(a.t) - centro(c)) ? b : a));
          return perto.t === t;
        });
        return { inicio: `${linha.m[1]}:${linha.m[2]}`, fim: `${linha.m[3]}:${linha.m[4]}`, nome: celula ? limparNome(celula.texto) : '' };
      }),
    }));
  }).sort((a, b) => a.mes - b.mes || a.dia - b.dia);
}

/** Interpreta o texto do PDF. Lança EscalaPdfIlegivel quando não é uma escala que dá para ler com segurança. */
export function interpretarEscala(itens: TextoPdf[]): EscalaLida {
  const textos = juntarTextos(itens);
  if (!textos.length) {
    throw new EscalaPdfIlegivel('Este PDF é uma imagem, sem texto dentro. Gere o PDF direto do sistema da escala, sem escanear nem tirar foto.');
  }
  const titulo = (chave: string) => textos.find(t => letras(t.texto).startsWith(chave));
  const inicioConservacao = titulo('CONSERVACAO');
  const inicioRadio = titulo('ESCALADERADIO');
  const noites = titulo('NOITESDESERVICO');
  const corrido = textos.map(t => t.texto).join(' ');
  const compacto = letras(corrido);
  const mesAno = compacto.match(new RegExp(`(${MESES.join('|')})(?:DE)?(20\\d{2})`));

  if (!inicioConservacao || !inicioRadio || !mesAno) {
    throw new EscalaPdfIlegivel('Não reconheci esta escala. Ela precisa ter o mês e o ano, as viaturas, a conservação e a escala de rádio, no mesmo modelo de sempre.');
  }

  const { vagas, notas, encontradas } = lerViaturas(textos, (noites ?? inicioConservacao).y - 1);
  const rodape = textos.filter(t => t.texto.startsWith('*') && t.y > inicioConservacao.y && t.y < inicioRadio.y);
  const fimConservacao = Math.min(inicioRadio.y - inicioRadio.altura * 0.5, ...rodape.map(t => t.y - 1));
  const radio = lerRadio(textos, inicioRadio.y);
  if (encontradas < 3 || !radio.length || radio.every(n => !n.horarios.length)) {
    throw new EscalaPdfIlegivel('Não consegui ler as viaturas ou a escala de rádio deste PDF. O desenho da página pode ter mudado.');
  }

  const ferias = new Set<string>();
  for (const m of notas.matchAll(/(\p{Lu}[\p{Lu}'’.-]+(?:\s\p{Lu}[\p{Lu}'’.-]+)*)\s*\(\s*f[ée]rias\s*\)/gu)) ferias.add(limparNome(m[1]));
  for (const t of rodape) {
    const m = t.texto.match(/ferista:\s*.+?\s+no lugar de\s+(.+)$/i);
    if (m) ferias.add(limparNome(m[1]));
  }

  return {
    mes: MESES.indexOf(mesAno[1]) + 1,
    ano: Number(mesAno[2]),
    horarioInicio: corrido.match(/das\s+(\d{2}:\d{2})\s+[àa]s/i)?.[1] || radio[0].horarios[0]?.inicio || '',
    vagas,
    ferias: [...ferias],
    ...lerConservacao(textos, inicioConservacao.y + inicioConservacao.altura * 0.5, fimConservacao),
    radio,
  };
}
