import type { Bombeiro } from '../types/bombeiro';
import type { FeriasGozo } from '../types/ferias';
import type { SubstituicaoTemporaria } from '../types/substituicaoTemporaria';
import type { VigenciaSubstituicao } from '../services/vigenciaSubstituicaoService';
import type { TextoPdf } from './escalaPdfLeitura';
import { estaNoPeriodoISO, formatarDataBR, normalizarDataISO, somarDiasISO } from './datas';

/** Lista de presença do DDS: todo o efetivo ativo, com quem assina e quem está fora no dia. */

export type SituacaoDds = 'assina' | 'ferias' | 'inss' | 'afastado';

export const SITUACOES_DDS: { value: SituacaoDds; label: string; noPdf: string }[] = [
  { value: 'assina', label: 'Assina', noPdf: '' },
  { value: 'ferias', label: 'Férias', noPdf: 'FÉRIAS' },
  { value: 'inss', label: 'Afastamento INSS', noPdf: 'AFASTAMENTO INSS' },
  { value: 'afastado', label: 'Outro afastamento', noPdf: 'AFASTAMENTO' },
];

export interface PessoaDds {
  id: string;
  nome: string;
  equipe: string;
  /** Como sai no documento: o cargo do dia, com * quando a pessoa está de substituta. */
  cargo: string;
  situacao: SituacaoDds;
  /** De onde veio a situação, ou o que vale conferir (férias que começam logo). */
  detalhe: string;
  /** Marcação feita à mão no DDS anterior e trazida para este. */
  repetida?: boolean;
  /** Colocada à mão: não está no efetivo e vale só para o DDS. O e-mail é o digitado na lista. */
  incluida?: boolean;
  email?: string;
}

/** DDS já criado, com a lista do jeito que foi conferida. */
export interface DdsSalvo {
  id: string;
  assunto: string;
  mes: number;
  ano: number;
  /** manual: a situação foi escolhida por quem conferiu, não veio do cadastro. */
  pessoas: (Pick<PessoaDds, 'id' | 'nome' | 'equipe' | 'cargo' | 'situacao' | 'incluida' | 'email'> & { manual: boolean })[];
  retiradas: string[];
  createdAt: string;
}

/** Férias que começam até aqui aparecem como aviso, porque a pessoa pode não assinar a tempo. */
const DIAS_AVISO_FERIAS = 15;

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const cargoNoDocumento = (cargo: string) => (cargo === 'GS' ? 'BA-GS' : cargo);
const ate = (fim: string) => (normalizarDataISO(fim) === '9999-12-31' ? 'sem data de volta' : `até ${formatarDataBR(fim)}`);

export function montarListaDds(params: {
  bombeiros: Bombeiro[];
  feriasGozo: FeriasGozo[];
  afastamentos: SubstituicaoTemporaria[];
  vigencias: VigenciaSubstituicao[];
  data: string;
}): PessoaDds[] {
  const { bombeiros, feriasGozo, afastamentos, vigencias, data } = params;
  return bombeiros
    .filter(b => !b.dataDesligamento && b.cargo !== 'OC')
    .map((b): PessoaDds => {
      const vigencia = vigencias.find(v =>
        v.ativa && v.substitutoId === b.id && v.funcionarioOriginalId !== b.id &&
        !!v.cargoExercido && v.cargoExercido !== b.cargo && estaNoPeriodoISO(data, v.dataInicio, v.dataFim));
      const base = {
        id: b.id,
        nome: b.nomeCompleto.trim().replace(/\s+/g, ' '),
        equipe: b.equipe,
        cargo: vigencia ? `${cargoNoDocumento(vigencia.cargoExercido)}*` : cargoNoDocumento(b.cargo),
      };

      // Extra e substituição não tiram a pessoa do DDS; só o afastamento aprovado tira.
      const fora = afastamentos.filter(a =>
        a.funcionarioId === b.id && a.tipo === 'Afastamento' && a.status === 'Aprovada' &&
        estaNoPeriodoISO(data, a.dataInicio, a.dataFim));
      const inss = fora.find(a => a.motivo === 'INSS' || a.motivo === 'INSS Indeterminado');
      if (inss) return { ...base, situacao: 'inss', detalhe: `INSS ${ate(inss.dataFim)}` };

      const ferias = feriasGozo.find(f => f.funcionarioId === b.id && estaNoPeriodoISO(data, f.dataInicio, f.dataFim));
      if (ferias) return { ...base, situacao: 'ferias', detalhe: `Férias ${ate(ferias.dataFim)}` };
      if (fora[0]) return { ...base, situacao: 'afastado', detalhe: `Afastamento ${ate(fora[0].dataFim)}` };

      const limite = somarDiasISO(data, DIAS_AVISO_FERIAS);
      const proximas = feriasGozo
        .filter(f => f.funcionarioId === b.id && normalizarDataISO(f.dataInicio) > data && normalizarDataISO(f.dataInicio) <= limite)
        .sort((x, y) => normalizarDataISO(x.dataInicio).localeCompare(normalizarDataISO(y.dataInicio)))[0];
      return { ...base, situacao: 'assina', detalhe: proximas ? `Férias a partir de ${formatarDataBR(proximas.dataInicio)}` : '' };
    })
    .sort(porNome);
}

export const EQUIPE_INCLUIDA = 'Fora do efetivo';
const porNome = (a: PessoaDds, b: PessoaDds) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
const chaveNome = (nome: string) => semAcento(nome).replace(/\s+/g, ' ');

/** Coloca a pessoa no lugar dela na ordem alfabética. */
export const porNaLista = (lista: PessoaDds[], pessoa: PessoaDds): PessoaDds[] => [...lista, pessoa].sort(porNome);

/** O que está errado no e-mail digitado, ou vazio. O Autentique recusa e-mail com "+". */
export function problemaNoEmail(email: string): string {
  const limpo = email.trim();
  if (!limpo) return 'Escreva o e-mail de quem vai assinar.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) return 'Este e-mail não está completo.';
  return limpo.includes('+') ? 'O Autentique não aceita e-mail com "+". Use outro.' : '';
}

/** A pessoa pronta para entrar na lista, ou a frase que explica por que não pode. */
export function criarPessoaIncluida(
  dados: { nome: string; cargo: string; situacao: SituacaoDds; email: string },
  doSistema: PessoaDds[],
  pessoas: PessoaDds[],
): PessoaDds | string {
  const nome = dados.nome.trim().replace(/\s+/g, ' ');
  const cargo = dados.cargo.trim().toLocaleUpperCase('pt-BR');
  if (nome.split(' ').length < 2 || !/^[A-Za-zÀ-ÿ .'-]+$/.test(nome)) return 'Escreva o nome completo, só com letras.';
  if (!/^[A-Z0-9À-Ý .-]+$/.test(cargo)) return 'Escreva o cargo, por exemplo BA-2.';
  const mesma = (p: PessoaDds) => chaveNome(p.nome) === chaveNome(nome);
  if (pessoas.some(mesma)) return `${nome} já está na lista.`;
  if (doSistema.some(mesma)) return `${nome} está no efetivo. Use o botão “Incluir” em “Fora deste DDS”.`;
  const erroEmail = dados.situacao === 'assina' ? problemaNoEmail(dados.email) : '';
  if (erroEmail) return erroEmail;
  return {
    id: `fora-${chaveNome(nome).toLowerCase().replace(/[^a-z]+/g, '-')}`,
    nome, cargo, equipe: EQUIPE_INCLUIDA, situacao: dados.situacao, detalhe: '', incluida: true,
    email: dados.situacao === 'assina' ? dados.email.trim() : '',
  };
}

/** A lista do jeito que foi conferida, para ficar guardada e servir de base ao próximo DDS. */
export function pessoasParaSalvar(pessoas: PessoaDds[], doSistema: PessoaDds[]): DdsSalvo['pessoas'] {
  const originais = new Map(doSistema.map(p => [p.id, p]));
  return pessoas.map(p => ({
    id: p.id, nome: p.nome, equipe: p.equipe, cargo: p.cargo, situacao: p.situacao,
    manual: !!p.incluida || originais.get(p.id)?.situacao !== p.situacao,
    ...(p.incluida ? { incluida: true, email: p.email?.trim() ?? '' } : {}),
  }));
}

/**
 * Começa a lista pelo que foi marcado à mão no DDS anterior. Férias e afastamentos lançados no sistema são
 * sempre os de agora: quem já voltou volta a assinar, e quem saiu de férias aparece de férias.
 * Quem foi incluído à mão continua, a não ser que já tenha entrado no efetivo.
 */
export function aproveitarDdsAnterior(lista: PessoaDds[], anterior: DdsSalvo | undefined): PessoaDds[] {
  if (!anterior) return lista;
  const antes = new Map(anterior.pessoas.map(p => [p.id, p]));
  const retiradas = new Set(anterior.retiradas);
  const noEfetivo = new Set(lista.map(p => chaveNome(p.nome)));
  const incluidas = anterior.pessoas
    .filter(p => p.incluida && !noEfetivo.has(chaveNome(p.nome)))
    .map(({ manual: _, ...p }): PessoaDds => ({ ...p, detalhe: '', repetida: true }));
  return [...lista.filter(p => !retiradas.has(p.id)).map(p => {
    const marcada = antes.get(p.id);
    return p.situacao === 'assina' && marcada?.manual && marcada.situacao !== 'assina'
      ? { ...p, situacao: marcada.situacao, repetida: true }
      : p;
  }), ...incluidas].sort(porNome);
}

const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/** "DEZEMBRO 2026", "Dezembro de 2026" ou "18/12/2026". */
export function mesDaFolha(data: string): { mes: number; ano: number } | null {
  const texto = semAcento(data);
  const ano = Number(texto.match(/\b20\d{2}\b/)?.[0]);
  const mes = MESES.findIndex(m => texto.includes(m)) + 1 || Number(texto.match(/\b\d{1,2}\/(\d{1,2})\/20\d{2}/)?.[1]);
  return ano && mes >= 1 && mes <= 12 ? { mes, ano } : null;
}

export interface FolhaDds {
  assunto: string;
  data: string;
  /** Páginas da folha da empresa que entram no documento (antes de qualquer lista de presença). */
  paginas: number;
  /** Onde está a palavra PÁGINA do cabeçalho, para renumerar o documento. */
  rotuloPagina: { x: number; y: number; largura: number };
}

export class FolhaDdsIlegivel extends Error {}

/** Lê assunto e data da folha que a empresa manda (MMS.BR.ST.FOR.009). */
export function lerFolhaDds(textos: TextoPdf[]): FolhaDds {
  const primeira = textos.filter(t => (t.pagina ?? 1) === 1);
  const rotulo = (nome: string) => primeira.find(t => semAcento(t.texto).startsWith(nome));
  const assunto = rotulo('ASSUNTO');
  const contrato = rotulo('CONTRATO');
  const conteudo = rotulo('CONTEUDO');
  const data = rotulo('DATA');
  const pagina = primeira.find(t => semAcento(t.texto) === 'PAGINA');
  if (!assunto || !contrato || !conteudo || !pagina) {
    throw new FolhaDdsIlegivel('Não reconheci a folha do DDS neste PDF. Use o arquivo que a empresa manda, sem escanear nem fotografar.');
  }
  const juntar = (itens: TextoPdf[]) => itens
    .sort((a, b) => (Math.abs(a.y - b.y) > 3 ? a.y - b.y : a.x - b.x))
    .map(t => t.texto.trim()).join(' ').replace(/\s+/g, ' ').trim();
  const lista = textos.filter(t => semAcento(t.texto).startsWith('NOME LEGIVEL')).map(t => t.pagina ?? 1);
  const total = Math.max(...textos.map(t => t.pagina ?? 1));
  return {
    assunto: juntar(primeira.filter(t => t.y > assunto.y + 3 && t.y < contrato.y - 3)),
    data: data ? juntar(primeira.filter(t => t.y > data.y + 3 && t.y < conteudo.y - 3 && t.x >= data.x - 5)) : '',
    paginas: Math.max(1, lista.length ? Math.min(...lista) - 1 : total),
    rotuloPagina: { x: pagina.x, y: pagina.y, largura: pagina.largura },
  };
}
