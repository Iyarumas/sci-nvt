import type { AtivoItem } from '../components/ui/SearchSelect';
import type { Bombeiro } from '../types/bombeiro';
import type { DocumentFill } from '../types/document';
import type { EscalaMensalCompleta } from '../types/escalaMensal';
import type { EscalaDiaria, TrocaSlot } from '../types/escala';
import type { EscalaFeriasItem, FeriasGozo } from '../types/ferias';
import type { SubstituicaoTemporaria } from '../types/substituicaoTemporaria';
import type { VigenciaSubstituicao } from '../services/vigenciaSubstituicaoService';
import {
  dataLocalISO,
  estaNoPeriodoISO,
  mesmoDiaISO,
  normalizarDataISO,
  parseDataLocalISO,
  periodosSobrepostosISO,
} from './datas';
import { equipeEstaNoPlantao } from './equipes';
import { vagaAbertaDeSubstituicaoTemporaria } from './efetivoMensal';

/** A ausência pode continuar no mês seguinte, mesmo quando não há vigência de cobertura. */
export function filtrarAfastamentosQuadroEfetivosPorMes(
  substituicoes: SubstituicaoTemporaria[],
  mes: number,
  ano: number,
): SubstituicaoTemporaria[] {
  const inicioMes = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const fimMes = dataLocalISO(new Date(ano, mes, 0));
  return substituicoes.filter(sub =>
    sub.tipo === 'Afastamento' && sub.status === 'Aprovada' &&
    periodosSobrepostosISO(sub.dataInicio, sub.dataFim, inicioMes, fimMes)
  );
}

/** Recorte do quadro mensal de férias; o efetivo diário continua usando as datas de vigência. */
export function filtrarQuadroEfetivosPorMes({
  feriasGozo,
  itensEscala,
  vigencias,
  mes,
  ano,
}: {
  feriasGozo: FeriasGozo[];
  itensEscala: EscalaFeriasItem[];
  vigencias: VigenciaSubstituicao[];
  mes: number;
  ano: number;
}): { feriasGozo: FeriasGozo[]; itensEscala: EscalaFeriasItem[]; vigencias: VigenciaSubstituicao[] } {
  const mesPrefixo = `${ano}-${String(mes).padStart(2, '0')}-`;
  const mesInicio = `${mesPrefixo}01`;
  const mesFim = dataLocalISO(new Date(ano, mes, 0));
  const iniciaNoMes = (data: string) => normalizarDataISO(data).startsWith(mesPrefixo);
  const gozosPorId = new Map(feriasGozo.map(g => [g.id, g]));
  const raizesFerias = new Map(vigencias
    .filter(v => v.motivo === 'ferias' && v.feriasId)
    .map(v => [v.feriasId, v]));

  return {
    feriasGozo: feriasGozo.filter(g => iniciaNoMes(g.dataInicio)),
    itensEscala: itensEscala.filter(item => {
      if (item.rejeitado || !item.feriasGozoId || item.mes !== mes || !iniciaNoMes(item.dataInicio)) return false;
      const gozo = gozosPorId.get(item.feriasGozoId);
      return !gozo || iniciaNoMes(gozo.dataInicio);
    }),
    vigencias: vigencias.filter(v => {
      if (!v.ativa || !v.substitutoId || v.substitutoId === v.funcionarioOriginalId) return false;
      if (!periodosSobrepostosISO(v.dataInicio, v.dataFim, mesInicio, mesFim)) return false;

      const gozo = gozosPorId.get(v.feriasId);
      if (gozo) return iniciaNoMes(gozo.dataInicio);
      const raizFerias = raizesFerias.get(v.feriasId);
      if (raizFerias) return iniciaNoMes(raizFerias.dataInicio);
      if (v.motivo === 'ferias') return iniciaNoMes(v.dataInicio);

      // Afastamentos e suas cascatas podem continuar por vários meses.
      return true;
    }),
  };
}

/** Oculta a vaga nominal de quem já está exibido cobrindo outra vaga do mesmo quadro. */
export function resolverPosicoesQuadroEfetivos(
  membros: Bombeiro[],
  coberturasPorVaga: ReadonlyMap<string, string>,
): { posicoes: Bombeiro[]; totalEfetivos: number } {
  const substitutosExibidos = new Set(membros.flatMap(m => {
    const substitutoId = coberturasPorVaga.get(m.id);
    return substitutoId && substitutoId !== m.id ? [substitutoId] : [];
  }));
  const posicoes = membros.filter(m => {
    const substitutoId = coberturasPorVaga.get(m.id);
    return !substitutosExibidos.has(m.id) || (!!substitutoId && substitutoId !== m.id);
  });
  const totalEfetivos = new Set(posicoes.map(m => coberturasPorVaga.get(m.id) || m.id)).size;
  return { posicoes, totalEfetivos };
}

export interface EfetivoOperacionalEntry {
  bombeiro: Bombeiro;
  cargoExercido: string;
  substituindo?: {
    id: string;
    nome: string;
    cargo: string;
  };
}

function nomeKey(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function textoTrocaKey(value: unknown): string {
  return nomeKey(value);
}

export function campoTrocaServico(data: Record<string, any> | undefined, ...keys: string[]): unknown {
  if (!data) return '';
  for (const key of keys) {
    const value = data[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
}

export function trocaServicoAprovada(fill: DocumentFill): boolean {
  const status = String(fill?.status || '').toLocaleLowerCase('pt-BR');
  if (status === 'signed') return true;
  if (status === 'cancelled') return false;

  const fd = fill?.filled_data || {};
  const parecer = textoTrocaKey(campoTrocaServico(
    fd,
    'deferido_indeferido',
    'parecer',
    'status_aprovacao',
    'statusAprovacao',
    'status_troca',
    'statusTroca',
  ));
  return parecer === 'deferido' || parecer === 'aprovada' || parecer === 'aprovado';
}

export function trocaServicoTemCamposBasicos(fill: DocumentFill): boolean {
  const fd = fill?.filled_data || {};
  const nomeSolicitante = campoTrocaServico(fd, 'nome_solicitante', 'nomeSolicitante', 'solicitante_nome', 'solicitanteNome');
  const nomeSolicitado = campoTrocaServico(fd, 'nome_solicitado', 'nomeSolicitado', 'solicitado_nome', 'solicitadoNome');
  const dataSolicitada = campoTrocaServico(fd, 'data_solicitada', 'dataSolicitada', 'data_plantao_solicitante', 'dataPlantaoSolicitante');
  const dataFolgaSolicitado = campoTrocaServico(fd, 'data_folga_solicitado', 'dataFolgaSolicitado', 'data_folga_solicitado_iso', 'dataFolgaSolicitadoIso');
  return !!(nomeSolicitante && nomeSolicitado && (dataSolicitada || dataFolgaSolicitado));
}

function cargoCampo(value: unknown): string {
  return String(value || '').split(' - ')[0].trim();
}

function pessoasPorNome(nome: unknown, pessoas: Bombeiro[]): Bombeiro[] {
  const alvo = nomeKey(nome);
  if (!alvo) return [];

  const tokens = alvo.split(' ').filter(token => token.length > 1);
  return [...pessoas]
    .filter(pessoa => {
      const completo = nomeKey(pessoa.nomeCompleto);
      const guerra = nomeKey(pessoa.nomeGuerra);
      if (completo && (alvo === completo || alvo.includes(completo))) return true;
      if (completo && tokens.length >= 2 && (completo.includes(alvo) || tokens.every(token => completo.includes(token)))) return true;
      if (guerra && (alvo === guerra || alvo.startsWith(`${guerra} `) || alvo.endsWith(` ${guerra}`))) return true;
      return false;
    })
    .sort((a, b) => {
      const aExato = nomeKey(a.nomeCompleto) === alvo || nomeKey(a.nomeGuerra) === alvo ? 1 : 0;
      const bExato = nomeKey(b.nomeCompleto) === alvo || nomeKey(b.nomeGuerra) === alvo ? 1 : 0;
      if (aExato !== bExato) return bExato - aExato;
      return nomeKey(b.nomeCompleto).length - nomeKey(a.nomeCompleto).length;
    });
}

function identidadePessoaKey(pessoa: Bombeiro): string {
  return nomeKey(pessoa.nomeCompleto) || nomeKey(pessoa.nomeGuerra);
}

const CARGO_POR_FUNCAO_MENSAL: Record<string, string> = {
  BaCe: 'BA-CE',
  BaLr: 'BA-LR',
  BaMc: 'BA-MC',
  Ba2: 'BA-2',
  'Ba2-1': 'BA-2',
  'Ba2-2': 'BA-2',
};

function cargoPorFuncaoMensal(funcaoNoVeiculo: unknown): string {
  return CARGO_POR_FUNCAO_MENSAL[String(funcaoNoVeiculo || '')] || '';
}

function pessoaCorrespondeReferencia(pessoa: Bombeiro, id?: unknown, ...nomes: unknown[]): boolean {
  const idRef = String(id || '').trim();
  if (idRef && pessoa.id === idRef) return true;
  const nomesPessoa = [pessoa.nomeCompleto, pessoa.nomeGuerra].map(nomeKey).filter(Boolean);
  return nomes
    .map(nomeKey)
    .filter(Boolean)
    .some(nome => nomesPessoa.includes(nome));
}

export function escalaMensalDoPlantao(
  escalasCompletas: EscalaMensalCompleta[] | undefined,
  equipe: string,
  dataPlantao: string,
): EscalaMensalCompleta | undefined {
  const data = parseDataLocalISO(dataPlantao);
  if (Number.isNaN(data.getTime())) return undefined;
  return (escalasCompletas || []).find(completa =>
    completa.config?.equipe === equipe &&
    completa.config?.mes === data.getMonth() + 1 &&
    completa.config?.ano === data.getFullYear()
  );
}

function referenciasMensaisDoPlantao(completa: EscalaMensalCompleta | undefined, dataPlantao: string) {
  if (!completa) return [];
  const data = parseDataLocalISO(dataPlantao);
  const dia = Number.isNaN(data.getTime()) ? 0 : data.getDate();
  const parada = completa.paradas?.find(p => mesmoDiaISO(p.data, dataPlantao) || p.dia === dia);
  const refs: Array<{ id?: string; nome?: string; nomeGuerra?: string; cargo: string }> = [];
  const addNome = (nome: unknown, cargo: string) => {
    const texto = String(nome || '').trim();
    if (!texto || texto === '-') return;
    refs.push({ nome: texto, nomeGuerra: texto, cargo });
  };

  addNome(parada?.veiculos?.cciF2?.baCe, 'BA-CE');
  addNome(parada?.veiculos?.cciF2?.baMc, 'BA-MC');
  addNome(parada?.veiculos?.cciF2?.ba2, 'BA-2');
  addNome(parada?.veiculos?.cciF3?.baMc, 'BA-MC');
  addNome(parada?.veiculos?.cciF3?.ba2_1, 'BA-2');
  addNome(parada?.veiculos?.cciF3?.ba2_2, 'BA-2');
  addNome(parada?.veiculos?.crs?.baMc, 'BA-MC');
  addNome(parada?.veiculos?.crs?.baLr, 'BA-LR');
  addNome(parada?.veiculos?.crs?.ba2_1, 'BA-2');
  addNome(parada?.veiculos?.crs?.ba2_2, 'BA-2');

  // A configuração é a referência do mês; a guarnição gerada vale para este dia.
  if (parada?.veiculos) return refs;

  for (const pessoa of completa.config?.pessoas || []) {
    refs.push({
      id: pessoa.id,
      nome: pessoa.nome,
      nomeGuerra: pessoa.nomeGuerra,
      cargo: cargoPorFuncaoMensal(pessoa.funcaoNoVeiculo) || '',
    });
  }

  return refs;
}

function cargoMensalNoPlantao(params: {
  bombeiro: Bombeiro;
  cargoMensal: string;
  porId: ReadonlyMap<string, Bombeiro>;
  vigencias: VigenciaSubstituicao[];
  feriasGozo: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): string | null {
  const { bombeiro, cargoMensal, porId, vigencias, feriasGozo, equipe, dataPlantao } = params;
  const cargo = cargoMensal || bombeiro.cargo;
  const historicoVigencias = vigencias.filter(v =>
    v.substitutoId === bombeiro.id &&
    v.substitutoId !== v.funcionarioOriginalId &&
    (porId.get(v.funcionarioOriginalId)?.equipe || v.equipe) === equipe &&
    (v.cargoExercido || porId.get(v.funcionarioOriginalId)?.cargo || v.cargoOriginalFuncionario) === cargo
  );
  const historicoFerias = feriasGozo.filter(g =>
    g.substitutoId === bombeiro.id &&
    (porId.get(g.funcionarioId)?.equipe || g.equipe) === equipe &&
    (g.funcaoSubstituicao || porId.get(g.funcionarioId)?.cargo) === cargo
  );
  if (historicoVigencias.length === 0 && historicoFerias.length === 0) return cargo;

  const temCoberturaNoDia = historicoVigencias.some(v =>
    v.ativa && estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim)
  ) || historicoFerias.some(g => estaNoPeriodoISO(dataPlantao, g.dataInicio, g.dataFim));
  if (temCoberturaNoDia) return cargo;

  // Uma mensal antiga pode ter gravado o cargo temporário para todos os plantões.
  // Encerrada a cobertura, membros da equipe voltam ao cargo cadastrado.
  return bombeiro.equipe === equipe ? bombeiro.cargo : null;
}

/**
 * Troca de chefe ou líder no cadastro depois que a mensal foi gerada: a mensal ainda mostra a pessoa
 * na vaga antiga. O titular do cadastro (BA-CE/BA-LR) assume a função e quem saiu dela volta ao
 * próprio cargo. Coberturas do dia (férias, substituição) e pessoas de fora continuam como estão.
 */
function aplicarChefiaDoCadastro(params: {
  membros: Array<{ bombeiro: Bombeiro; cargoExercido: string }>;
  ativos: Bombeiro[];
  vigencias: VigenciaSubstituicao[];
  feriasGozo: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): void {
  const { membros, ativos, vigencias, feriasGozo, equipe, dataPlantao } = params;
  const cobrindo = new Set<string>();
  const ausentes = new Set<string>();
  for (const v of vigencias) {
    if (!v.ativa || !v.substitutoId || !estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim)) continue;
    if (v.substitutoId === v.funcionarioOriginalId) continue;
    cobrindo.add(v.substitutoId);
    ausentes.add(v.funcionarioOriginalId);
  }
  for (const g of feriasGozo) {
    if (!estaNoPeriodoISO(dataPlantao, g.dataInicio, g.dataFim)) continue;
    if (g.substitutoId) cobrindo.add(g.substitutoId);
    ausentes.add(g.funcionarioId);
  }

  for (const cargo of ['BA-CE', 'BA-LR']) {
    const titular = ativos.find(b =>
      b.equipe === equipe && b.cargo === cargo && !ausentes.has(b.id) && !cobrindo.has(b.id)
    );
    if (!titular) continue;
    const naVaga = membros.filter(m => m.cargoExercido === cargo);
    if (naVaga.some(m =>
      m.bombeiro.cargo === cargo || m.bombeiro.equipe !== equipe || cobrindo.has(m.bombeiro.id)
    )) continue;
    for (const membro of naVaga) membro.cargoExercido = membro.bombeiro.cargo;
    const membroTitular = membros.find(m => m.bombeiro.id === titular.id);
    if (membroTitular) membroTitular.cargoExercido = cargo;
  }
}

export function montarMembrosEscalaMensalPlantao(params: {
  bombeiros: Bombeiro[];
  escalasCompletas?: EscalaMensalCompleta[];
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): Array<{ bombeiro: Bombeiro; cargoExercido: string }> {
  const { bombeiros, escalasCompletas, vigencias = [], feriasGozo = [], equipe, dataPlantao } = params;
  const completa = escalaMensalDoPlantao(escalasCompletas, equipe, dataPlantao);
  const ativos = bombeiros.filter(b => !b.dataDesligamento);
  const porId = new Map(ativos.map(b => [b.id, b]));
  const usados = new Set<string>();
  const membros: Array<{ bombeiro: Bombeiro; cargoExercido: string }> = [];

  for (const ref of referenciasMensaisDoPlantao(completa, dataPlantao)) {
    const bombeiro = ativos.find(b => pessoaCorrespondeReferencia(b, ref.id, ref.nome, ref.nomeGuerra));
    if (!bombeiro || usados.has(bombeiro.id)) continue;
    const cargoExercido = cargoMensalNoPlantao({
      bombeiro, cargoMensal: ref.cargo, porId, vigencias, feriasGozo, equipe, dataPlantao,
    });
    if (!cargoExercido) continue;
    membros.push({ bombeiro, cargoExercido });
    usados.add(bombeiro.id);
  }

  aplicarChefiaDoCadastro({ membros, ativos, vigencias, feriasGozo, equipe, dataPlantao });
  return membros;
}

export function resolverPessoaNoPlantaoOperacional(params: {
  pessoa?: Bombeiro;
  bombeiros: Bombeiro[];
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  escalasCompletas?: EscalaMensalCompleta[];
  equipe: string;
  dataPlantao: string;
}): { pertence: boolean; cargoExercido?: string } {
  const { pessoa, bombeiros, vigencias = [], feriasGozo = [], escalasCompletas, equipe, dataPlantao } = params;
  if (!pessoa || !equipe || !dataPlantao) return { pertence: false };
  const ativos = bombeiros.filter(b => !b.dataDesligamento);
  const porId = new Map(ativos.map(b => [b.id, b]));
  const vigencia = vigencias.find(v => {
    if (!v.ativa || v.substitutoId !== pessoa.id) return false;
    if (!estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim)) return false;
    const original = porId.get(v.funcionarioOriginalId);
    return (original?.equipe || v.equipe) === equipe;
  });
  if (vigencia) return { pertence: true, cargoExercido: vigencia.cargoExercido || pessoa.cargo };

  const gozo = feriasGozo.find(g =>
    g.substitutoId === pessoa.id &&
    (porId.get(g.funcionarioId)?.equipe || g.equipe) === equipe &&
    estaNoPeriodoISO(dataPlantao, g.dataInicio, g.dataFim)
  );
  if (gozo) {
    return { pertence: true, cargoExercido: gozo.funcaoSubstituicao || porId.get(gozo.funcionarioId)?.cargo || pessoa.cargo };
  }

  const membroMensal = montarMembrosEscalaMensalPlantao({ bombeiros, escalasCompletas, vigencias, feriasGozo, equipe, dataPlantao })
    .find(membro => membro.bombeiro.id === pessoa.id);
  if (membroMensal) return { pertence: true, cargoExercido: membroMensal.cargoExercido };

  if (pessoa.equipe === equipe) return { pertence: true, cargoExercido: pessoa.cargo };
  return { pertence: false };
}

interface TrocaServicoResolvida {
  saindo: Bombeiro;
  entrando: Bombeiro;
  funcaoSaindo: string;
  funcaoEntrando: string;
}

interface ExtraAfastamentoResolvido {
  ausente: Bombeiro;
  substituto: Bombeiro;
  cargoAusente: string;
  cargoExercido: string;
  equipePlantao: string;
}

interface AfastamentoResolvido {
  ausente: Bombeiro;
  cargoAusente: string;
  equipePlantao: string;
}

function montarTrocasServicoResolvidas(params: {
  bombeiros: Bombeiro[];
  trocaFills: DocumentFill[];
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  escalasCompletas?: EscalaMensalCompleta[];
  equipe: string;
  dataPlantao: string;
}): TrocaServicoResolvida[] {
  const { bombeiros, trocaFills, vigencias = [], feriasGozo = [], escalasCompletas, equipe, dataPlantao } = params;
  if (!equipe || !dataPlantao) return [];

  const ativos = bombeiros.filter(b => !b.dataDesligamento);
  const result: TrocaServicoResolvida[] = [];
  const usados = new Set<string>();

  for (const fill of trocaFills || []) {
    if (!trocaServicoAprovada(fill)) continue;
    if (!trocaServicoTemCamposBasicos(fill)) continue;

    const fd = fill.filled_data || {};
    const nomeSolicitante = campoTrocaServico(fd, 'nome_solicitante', 'nomeSolicitante', 'solicitante_nome', 'solicitanteNome');
    const nomeSolicitado = campoTrocaServico(fd, 'nome_solicitado', 'nomeSolicitado', 'solicitado_nome', 'solicitadoNome');
    const dataSolicitada = campoTrocaServico(fd, 'data_solicitada', 'dataSolicitada', 'data_plantao_solicitante', 'dataPlantaoSolicitante');
    const dataFolgaSolicitado = campoTrocaServico(fd, 'data_folga_solicitado', 'dataFolgaSolicitado', 'data_folga_solicitado_iso', 'dataFolgaSolicitadoIso');
    const solicitantes = pessoasPorNome(nomeSolicitante, ativos);
    const solicitados = pessoasPorNome(nomeSolicitado, ativos);
    if (solicitantes.length === 0 || solicitados.length === 0) continue;

    const add = (saindoCandidatos: Bombeiro[], entrandoCandidatos: Bombeiro[], funcaoSaindo: unknown, funcaoEntrando: unknown) => {
      const candidatoSaindo = saindoCandidatos
        .map(pessoa => ({
          pessoa,
          contexto: resolverPessoaNoPlantaoOperacional({
            pessoa,
            bombeiros: ativos,
            vigencias,
            feriasGozo,
            escalasCompletas,
            equipe,
            dataPlantao,
          }),
        }))
        .find(candidato => candidato.contexto.pertence);
      if (!candidatoSaindo) return;
      const saindo = candidatoSaindo.pessoa;
      const entrando = entrandoCandidatos.find(pessoa => pessoa.id !== saindo.id);
      if (!entrando) return;
      const chave = `${fill.id}:${saindo.id}:${entrando.id}`;
      if (usados.has(chave)) return;
      usados.add(chave);
      result.push({
        saindo,
        entrando,
        funcaoSaindo: candidatoSaindo.contexto.cargoExercido || cargoCampo(funcaoSaindo) || saindo.cargo,
        funcaoEntrando: cargoCampo(funcaoEntrando) || entrando.cargo,
      });
    };

    if (mesmoDiaISO(dataSolicitada, dataPlantao)) {
      add(
        solicitantes,
        solicitados,
        campoTrocaServico(fd, 'funcao_solicitante', 'funcaoSolicitante', 'cargo_solicitante', 'cargoSolicitante'),
        campoTrocaServico(fd, 'funcao_solicitado', 'funcaoSolicitado', 'cargo_solicitado', 'cargoSolicitado'),
      );
    }
    if (mesmoDiaISO(dataFolgaSolicitado, dataPlantao)) {
      add(
        solicitados,
        solicitantes,
        campoTrocaServico(fd, 'funcao_solicitado', 'funcaoSolicitado', 'cargo_solicitado', 'cargoSolicitado'),
        campoTrocaServico(fd, 'funcao_solicitante', 'funcaoSolicitante', 'cargo_solicitante', 'cargoSolicitante'),
      );
    }
  }

  return result;
}

export function montarTrocasServicoDoDia(params: {
  bombeiros: Bombeiro[];
  trocaFills: DocumentFill[];
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  escalasCompletas?: EscalaMensalCompleta[];
  equipe: string;
  dataPlantao: string;
}): TrocaSlot[] {
  return montarTrocasServicoResolvidas(params).map(troca => ({
    funcaoSaindo: troca.funcaoSaindo,
    nomeSaindo: troca.saindo.nomeCompleto || troca.saindo.nomeGuerra,
    funcaoEntrando: troca.funcaoEntrando,
    nomeEntrando: troca.entrando.nomeCompleto || troca.entrando.nomeGuerra,
  }));
}

export function montarEfetivoOperacional(params: {
  bombeiros: Bombeiro[];
  feriasGozo: FeriasGozo[];
  vigencias: VigenciaSubstituicao[];
  trocaFills: DocumentFill[];
  escalasCompletas?: EscalaMensalCompleta[];
  substituicoesTemporarias?: SubstituicaoTemporaria[];
  equipe: string;
  dataPlantao: string;
  aplicarTrocas?: boolean;
}): EfetivoOperacionalEntry[] {
  const {
    bombeiros,
    feriasGozo,
    vigencias,
    trocaFills,
    escalasCompletas,
    substituicoesTemporarias = [],
    equipe,
    dataPlantao,
    aplicarTrocas = true,
  } = params;
  if (!equipe || !dataPlantao) return [];

  const ativos = bombeiros.filter(b => !b.dataDesligamento);
  const porId = new Map(ativos.map(b => [b.id, b]));

  const trocasResolvidas = aplicarTrocas
    ? montarTrocasServicoResolvidas({ bombeiros: ativos, trocaFills, vigencias, feriasGozo, escalasCompletas, equipe, dataPlantao })
    : [];

  // Substituição/afastamento lançado para quem está cobrindo outra pessoa (troca de serviço no
  // plantão, férias ou corrente): o ausente sai do plantão e o substituto assume a vaga coberta.
  const ausentesPorSubstituicao = new Set<string>();
  const vagaHerdada = new Map<string, { equipe: string; cargo: string }>();
  for (const v of vigencias) {
    if (!v.ativa || !v.substitutoId || v.substitutoId === v.funcionarioOriginalId) continue;
    if (v.motivo !== 'substituicao' && v.motivo !== 'afastamento') continue;
    if (!estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim)) continue;
    ausentesPorSubstituicao.add(v.funcionarioOriginalId);
    const trocaDoAusente = trocasResolvidas.find(troca => troca.entrando.id === v.funcionarioOriginalId);
    if (trocaDoAusente && trocaDoAusente.saindo.id !== v.substitutoId) {
      vagaHerdada.set(v.id, { equipe, cargo: trocaDoAusente.funcaoSaindo || trocaDoAusente.saindo.cargo });
      continue;
    }
    const cobertura = coberturaDaPessoaNoPlantao({ pessoaId: v.funcionarioOriginalId, porId, vigencias, feriasGozo, dataPlantao });
    if (cobertura && cobertura.originalId !== v.substitutoId) {
      vagaHerdada.set(v.id, { equipe: cobertura.equipe, cargo: cobertura.cargo });
    }
  }
  const ausentePorSubstituicao = (bombeiro: Bombeiro): boolean => ausentesPorSubstituicao.has(bombeiro.id);

  const equipeDaVaga = (v: VigenciaSubstituicao): string => {
    const herdada = vagaHerdada.get(v.id);
    if (herdada?.equipe) return herdada.equipe;
    const original = porId.get(v.funcionarioOriginalId);
    return original?.equipe || v.equipe;
  };

  const vigenciasNoDia = vigencias
    .filter(v =>
      v.ativa &&
      v.substitutoId &&
      estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim) &&
      equipeDaVaga(v) === equipe
    )
    .map(v => {
      const herdada = vagaHerdada.get(v.id);
      if (!herdada?.cargo) return v;
      return { ...v, cargoExercido: herdada.cargo, cargoOriginalFuncionario: herdada.cargo };
    });
  const vigenciasReais = vigenciasNoDia.filter(v => v.substitutoId !== v.funcionarioOriginalId);
  const vigenciasAuto = vigenciasNoDia.filter(v =>
    v.substitutoId === v.funcionarioOriginalId &&
    !vagaAbertaDeSubstituicaoTemporaria(v, vigencias)
  );
  const realPorOriginal = new Map<string, VigenciaSubstituicao>();
  const realPorSubstituto = new Map<string, VigenciaSubstituicao>();
  for (const v of vigenciasReais) {
    realPorOriginal.set(v.funcionarioOriginalId, v);
    realPorSubstituto.set(v.substitutoId, v);
  }

  const trocaExcluidos = new Set<string>();
  const trocaExcluidosNomes = new Set<string>();
  const trocaIncluidos: EfetivoOperacionalEntry[] = [];
  for (const troca of trocasResolvidas) {
    trocaExcluidos.add(troca.saindo.id);
    trocaExcluidos.add(troca.entrando.id);
    trocaExcluidosNomes.add(identidadePessoaKey(troca.saindo));
    trocaExcluidosNomes.add(identidadePessoaKey(troca.entrando));
    trocaIncluidos.push({
      bombeiro: troca.entrando,
      cargoExercido: troca.funcaoSaindo || troca.saindo.cargo,
      substituindo: {
        id: troca.saindo.id,
        nome: troca.saindo.nomeCompleto,
        cargo: troca.funcaoSaindo || troca.saindo.cargo,
      },
    });
  }
  const excluidoPorTroca = (bombeiro: Bombeiro): boolean => (
    trocaExcluidos.has(bombeiro.id) ||
    trocaExcluidosNomes.has(identidadePessoaKey(bombeiro))
  );

  const gozosNoDia = feriasGozo.filter(g => estaNoPeriodoISO(dataPlantao, g.dataInicio, g.dataFim));
  const emGozo = new Set(gozosNoDia.map(g => g.funcionarioId));
  const vagasAbertas = new Set(vigenciasAuto.map(v => v.funcionarioOriginalId));

  const extrasAfastamento = montarExtrasAfastamentoResolvidos({
    substituicoes: substituicoesTemporarias,
    porId,
    vigencias,
    feriasGozo,
    equipe,
    dataPlantao,
  });
  const afastamentosNoPlantao = montarAfastamentosResolvidos({
    substituicoes: substituicoesTemporarias,
    porId,
    vigencias,
    feriasGozo,
    equipe,
    dataPlantao,
  });
  const extraAfastados = new Set(extrasAfastamento.map(extra => extra.ausente.id));
  const extraSubstitutos = new Set(extrasAfastamento.map(extra => extra.substituto.id));
  const afastadosTemporarios = new Set(afastamentosNoPlantao.map(afastamento => afastamento.ausente.id));

  const fallbackPorOriginal = new Map<string, { substituto: Bombeiro; cargo: string; original: Bombeiro }>();
  const fallbackPorSubstituto = new Map<string, { substituto: Bombeiro; cargo: string; original: Bombeiro }>();
  for (const gozo of gozosNoDia) {
    if (realPorOriginal.has(gozo.funcionarioId)) continue;
    const original = porId.get(gozo.funcionarioId);
    const substituto = gozo.substitutoId ? porId.get(gozo.substitutoId) : undefined;
    if (!original || !substituto) continue;
    if ((original.equipe || gozo.equipe) !== equipe) continue;
    const fallback = {
      substituto,
      cargo: gozo.funcaoSubstituicao || original.cargo,
      original,
    };
    fallbackPorOriginal.set(original.id, fallback);
    fallbackPorSubstituto.set(substituto.id, fallback);
  }

  const resultado: EfetivoOperacionalEntry[] = [];
  const adicionados = new Set<string>();
  const nomesAdicionados = new Set<string>();
  const adicionar = (bombeiro: Bombeiro, cargoExercido: string, substituindo?: EfetivoOperacionalEntry['substituindo']) => {
    const identidade = identidadePessoaKey(bombeiro);
    if (adicionados.has(bombeiro.id) || (identidade && nomesAdicionados.has(identidade))) return;
    resultado.push({ bombeiro, cargoExercido, substituindo });
    adicionados.add(bombeiro.id);
    if (identidade) nomesAdicionados.add(identidade);
  };

  for (const membroMensal of montarMembrosEscalaMensalPlantao({ bombeiros: ativos, escalasCompletas, vigencias, feriasGozo, equipe, dataPlantao })) {
    const membro = membroMensal.bombeiro;
    if (excluidoPorTroca(membro)) continue;
    if (ausentePorSubstituicao(membro)) continue;
    if (
      afastadosTemporarios.has(membro.id) ||
      extraAfastados.has(membro.id) ||
      extraSubstitutos.has(membro.id)
    ) {
      continue;
    }

    const substitui = realPorSubstituto.get(membro.id);
    const fallbackSubstitui = fallbackPorSubstituto.get(membro.id);
    if (substitui) {
      adicionar(membro, substitui.cargoExercido || membroMensal.cargoExercido || membro.cargo, {
        id: substitui.funcionarioOriginalId,
        nome: substitui.funcionarioOriginalNome,
        cargo: substitui.cargoOriginalFuncionario,
      });
      continue;
    }
    if (fallbackSubstitui) {
      adicionar(membro, fallbackSubstitui.cargo, {
        id: fallbackSubstitui.original.id,
        nome: fallbackSubstitui.original.nomeCompleto,
        cargo: fallbackSubstitui.original.cargo,
      });
      continue;
    }
    if (
      emGozo.has(membro.id) ||
      realPorOriginal.has(membro.id) ||
      fallbackPorOriginal.has(membro.id) ||
      vagasAbertas.has(membro.id)
    ) {
      continue;
    }
    adicionar(membro, membroMensal.cargoExercido || membro.cargo);
  }

  for (const membro of ativos.filter(b => b.equipe === equipe)) {
    if (excluidoPorTroca(membro)) continue;
    if (ausentePorSubstituicao(membro)) continue;
    if (
      afastadosTemporarios.has(membro.id) ||
      extraAfastados.has(membro.id) ||
      extraSubstitutos.has(membro.id)
    ) {
      continue;
    }

    const substitui = realPorSubstituto.get(membro.id);
    const fallbackSubstitui = fallbackPorSubstituto.get(membro.id);
    if (substitui) {
      adicionar(membro, substitui.cargoExercido || membro.cargo, {
        id: substitui.funcionarioOriginalId,
        nome: substitui.funcionarioOriginalNome,
        cargo: substitui.cargoOriginalFuncionario,
      });
      continue;
    }
    if (fallbackSubstitui) {
      adicionar(membro, fallbackSubstitui.cargo, {
        id: fallbackSubstitui.original.id,
        nome: fallbackSubstitui.original.nomeCompleto,
        cargo: fallbackSubstitui.original.cargo,
      });
      continue;
    }
    if (
      emGozo.has(membro.id) ||
      realPorOriginal.has(membro.id) ||
      fallbackPorOriginal.has(membro.id) ||
      vagasAbertas.has(membro.id) ||
      afastadosTemporarios.has(membro.id) ||
      extraAfastados.has(membro.id) ||
      extraSubstitutos.has(membro.id)
    ) {
      continue;
    }
    adicionar(membro, membro.cargo);
  }

  for (const extra of extrasAfastamento) {
    if (excluidoPorTroca(extra.substituto)) continue;
    adicionar(extra.substituto, extra.cargoExercido || extra.substituto.cargo, {
      id: extra.ausente.id,
      nome: extra.ausente.nomeCompleto,
      cargo: extra.cargoAusente || extra.ausente.cargo,
    });
  }

  for (const v of vigenciasReais) {
    if (afastadosTemporarios.has(v.substitutoId)) continue;
    if (ausentesPorSubstituicao.has(v.substitutoId)) continue;
    if (extraSubstitutos.has(v.substitutoId)) continue;
    const substituto = porId.get(v.substitutoId);
    if (!substituto) continue;
    if (excluidoPorTroca(substituto)) continue;
    adicionar(substituto, v.cargoExercido || substituto.cargo, {
      id: v.funcionarioOriginalId,
      nome: v.funcionarioOriginalNome,
      cargo: v.cargoOriginalFuncionario,
    });
  }

  for (const troca of trocaIncluidos) {
    if (ausentePorSubstituicao(troca.bombeiro)) continue;
    if (afastadosTemporarios.has(troca.bombeiro.id)) continue;
    if (extraSubstitutos.has(troca.bombeiro.id)) continue;
    adicionar(troca.bombeiro, troca.cargoExercido, troca.substituindo);
  }

  for (const fallback of fallbackPorSubstituto.values()) {
    if (afastadosTemporarios.has(fallback.substituto.id)) continue;
    if (ausentePorSubstituicao(fallback.substituto)) continue;
    if (extraSubstitutos.has(fallback.substituto.id)) continue;
    if (excluidoPorTroca(fallback.substituto)) continue;
    adicionar(fallback.substituto, fallback.cargo, {
      id: fallback.original.id,
      nome: fallback.original.nomeCompleto,
      cargo: fallback.original.cargo,
    });
  }

  const ordemCargo = ['GS', 'BA-CE', 'BA-LR', 'BA-MC', 'BA-2', 'BA-RE', 'OC'];
  return resultado.sort((a, b) => {
    const cargoA = ordemCargo.indexOf(a.cargoExercido);
    const cargoB = ordemCargo.indexOf(b.cargoExercido);
    if (cargoA !== cargoB) return cargoA - cargoB;
    return a.bombeiro.nomeGuerra.localeCompare(b.bombeiro.nomeGuerra);
  });
}

/**
 * Chefe (BA-CE) da equipe na data, pela mesma regra do efetivo da escala: inativo nunca aparece e,
 * nas férias ou substituição do titular, vale quem está cobrindo. Sem cobertura lançada, fica o
 * titular ativo do cadastro.
 */
export function chefeDaEquipeNoPlantao(params: {
  bombeiros: Bombeiro[];
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  escalasCompletas?: EscalaMensalCompleta[];
  equipe: string;
  dataPlantao: string;
}): Bombeiro | undefined {
  const { bombeiros, vigencias = [], feriasGozo = [], escalasCompletas, equipe, dataPlantao } = params;
  if (!equipe || !dataPlantao) return undefined;
  const noEfetivo = montarEfetivoOperacional({
    bombeiros, vigencias, feriasGozo, escalasCompletas, trocaFills: [], equipe, dataPlantao, aplicarTrocas: false,
  }).find(entry => entry.cargoExercido === 'BA-CE');
  return noEfetivo?.bombeiro
    || bombeiros.find(b => !b.dataDesligamento && b.equipe === equipe && b.cargo === 'BA-CE');
}

export function montarOpcoesEfetivoOperacional(efetivo: EfetivoOperacionalEntry[], equipe: string): AtivoItem[] {
  return efetivo.map(entry => ({
    id: entry.bombeiro.id,
    nomeGuerra: entry.bombeiro.nomeGuerra,
    nomeCompleto: entry.bombeiro.nomeCompleto,
    cargo: entry.cargoExercido,
    equipe,
  }));
}

/** Mantém cada membro no veículo do plantão, resolvendo a cobertura da sua vaga. */
export function montarGuarnicoesExercicio(params: {
  efetivo: EfetivoOperacionalEntry[];
  bombeiros?: Bombeiro[];
  escalaDiaria?: EscalaDiaria;
  escalasCompletas: EscalaMensalCompleta[];
  equipe: string;
  dataPlantao: string;
  hora: string;
}): { guarnicoes: EscalaDiaria['guarnicoes']; chefeEquipe: string; operadorComunicacoes: string } {
  const { efetivo, equipe, dataPlantao, hora } = params;
  const diaria = params.escalaDiaria?.equipe === equipe && mesmoDiaISO(params.escalaDiaria.dataPlantao, dataPlantao)
    ? params.escalaDiaria : undefined;
  const mensal = escalaMensalDoPlantao(params.escalasCompletas, equipe, dataPlantao);
  const parada = mensal?.paradas.find(p => mesmoDiaISO(p.data, dataPlantao));
  const nomeConfig = (veiculo: string, funcao: string) => {
    const pessoa = mensal?.config.pessoas.find(p => p.veiculo === veiculo && p.funcaoNoVeiculo === funcao);
    return pessoa?.nomeGuerra || pessoa?.nome || '';
  };
  const veiculos = parada?.veiculos;
  const origem = diaria?.guarnicoes || {
    cci02: {
      baMc: veiculos ? veiculos.cciF2.baMc : nomeConfig('cciF2', 'BaMc'),
      baCe: veiculos ? veiculos.cciF2.baCe : nomeConfig('cciF2', 'BaCe'),
      ba2: veiculos ? veiculos.cciF2.ba2 : nomeConfig('cciF2', 'Ba2'),
    },
    cci03: {
      baMc: veiculos ? veiculos.cciF3.baMc : nomeConfig('cciF3', 'BaMc'),
      ba2_1: veiculos ? veiculos.cciF3.ba2_1 : nomeConfig('cciF3', 'Ba2-1'),
      ba2_2: veiculos ? veiculos.cciF3.ba2_2 : nomeConfig('cciF3', 'Ba2-2'),
    },
    crs: {
      baMc: veiculos ? veiculos.crs.baMc : nomeConfig('crs', 'BaMc'),
      baLr: veiculos ? veiculos.crs.baLr : nomeConfig('crs', 'BaLr'),
      baRe1: veiculos ? veiculos.crs.ba2_1 : nomeConfig('crs', 'Ba2-1'),
      baRe2: veiculos ? veiculos.crs.ba2_2 : nomeConfig('crs', 'Ba2-2'),
    },
  };
  const resolve = (nome: string, cargos?: string[]) => {
    const key = nomeKey(nome);
    if (!key || key === '-') return undefined;
    const compativel = (entry: EfetivoOperacionalEntry) => !cargos || cargos.includes(entry.cargoExercido);
    // A cobertura tem prioridade se o titular ainda consta no efetivo em outro cargo.
    return efetivo.find(entry => {
      if (!compativel(entry) || !entry.substituindo) return false;
      const titular = params.bombeiros?.find(b => b.id === entry.substituindo?.id);
      return [entry.substituindo.nome, titular?.nomeGuerra, titular?.nomeCompleto].some(n => nomeKey(n) === key);
    })
      || efetivo.find(entry => compativel(entry) && [entry.bombeiro.nomeGuerra, entry.bombeiro.nomeCompleto].some(n => nomeKey(n) === key));
  };
  const usados = new Set<string>();
  const slot = (nome: string, cargos: string[]) => {
    const entry = resolve(nome, cargos);
    if (!entry || usados.has(entry.bombeiro.id)) return '';
    usados.add(entry.bombeiro.id);
    return entry.bombeiro.nomeGuerra;
  };
  const guarnicoes = {
    cci02: { baMc: slot(origem.cci02.baMc, ['BA-MC']), baCe: slot(origem.cci02.baCe, ['BA-CE']), ba2: slot(origem.cci02.ba2, ['BA-2']) },
    cci03: { baMc: slot(origem.cci03.baMc, ['BA-MC']), ba2_1: slot(origem.cci03.ba2_1, ['BA-2']), ba2_2: slot(origem.cci03.ba2_2, ['BA-2']) },
    crs: { baMc: slot(origem.crs.baMc, ['BA-MC']), baLr: slot(origem.crs.baLr, ['BA-LR']), baRe1: slot(origem.crs.baRe1, ['BA-RE', 'BA-2']), baRe2: slot(origem.crs.baRe2, ['BA-RE', 'BA-2']) },
  };
  // Escala feita antes da troca de chefe ou líder: a vaga traz o nome antigo, então entra quem exerce a função.
  if (diaria || mensal) {
    const quemExerce = (cargo: string) => {
      const entry = efetivo.find(e => e.cargoExercido === cargo && !usados.has(e.bombeiro.id));
      if (entry) usados.add(entry.bombeiro.id);
      return entry?.bombeiro.nomeGuerra || '';
    };
    if (!guarnicoes.cci02.baCe) guarnicoes.cci02.baCe = quemExerce('BA-CE');
    if (!guarnicoes.crs.baLr) guarnicoes.crs.baLr = quemExerce('BA-LR');
  }
  const noHorario = (inicio: string, fim: string) => inicio <= fim ? hora >= inicio && hora < fim : hora >= inicio || hora < fim;
  const nomeRadio = diaria
    ? diaria.radio.find(r => noHorario(r.horarioInicio, r.horarioFim))?.nomeGuerra
    : parada?.radio.find(r => noHorario(r.horario, r.horarioFim))?.pessoaNomeGuerra;
  const chefe = resolve(guarnicoes.cci02.baCe || diaria?.chefeEquipe || '', ['BA-CE']);
  return {
    guarnicoes,
    chefeEquipe: chefe?.bombeiro.nomeCompleto || '',
    operadorComunicacoes: resolve(nomeRadio || '')?.bombeiro.nomeGuerra || '',
  };
}

/**
 * Vaga que a pessoa está cobrindo no plantão: pela vigência (corrente de substituição) ou, sem
 * vigência, pelas férias em que ela foi escolhida como substituta. Quem substituir essa pessoa
 * herda essa vaga (equipe e função), e não a equipe/cargo de cadastro dela.
 */
export function coberturaDaPessoaNoPlantao(params: {
  pessoaId: string;
  porId: ReadonlyMap<string, Bombeiro>;
  vigencias?: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  dataPlantao: string;
}): { equipe: string; cargo: string; originalId: string } | null {
  const { pessoaId, porId, vigencias = [], feriasGozo = [], dataPlantao } = params;
  if (!pessoaId || !dataPlantao) return null;
  const vigencia = vigencias.find(v =>
    v.ativa &&
    v.substitutoId === pessoaId &&
    v.substitutoId !== v.funcionarioOriginalId &&
    estaNoPeriodoISO(dataPlantao, v.dataInicio, v.dataFim)
  );
  if (vigencia) {
    return {
      equipe: porId.get(vigencia.funcionarioOriginalId)?.equipe || vigencia.equipe,
      cargo: vigencia.cargoExercido || vigencia.cargoOriginalFuncionario,
      originalId: vigencia.funcionarioOriginalId,
    };
  }
  const gozo = feriasGozo.find(g =>
    g.substitutoId === pessoaId &&
    g.funcionarioId !== pessoaId &&
    estaNoPeriodoISO(dataPlantao, g.dataInicio, g.dataFim)
  );
  if (gozo) {
    const original = porId.get(gozo.funcionarioId);
    return {
      equipe: original?.equipe || gozo.equipe,
      cargo: gozo.funcaoSubstituicao || original?.cargo || '',
      originalId: gozo.funcionarioId,
    };
  }
  return null;
}

function contextoAfastamentoNoPlantao(params: {
  sub: SubstituicaoTemporaria;
  porId: Map<string, Bombeiro>;
  vigencias: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  dataPlantao: string;
}): AfastamentoResolvido | null {
  const { sub, porId, vigencias, feriasGozo, dataPlantao } = params;
  const ausente = porId.get(sub.funcionarioId);
  if (!ausente) return null;

  const cobertura = coberturaDaPessoaNoPlantao({ pessoaId: sub.funcionarioId, porId, vigencias, feriasGozo, dataPlantao });

  return {
    ausente,
    cargoAusente: cobertura?.cargo || sub.funcionarioCargo || ausente.cargo,
    equipePlantao: cobertura?.equipe || ausente.equipe,
  };
}

function montarAfastamentosResolvidos(params: {
  substituicoes: SubstituicaoTemporaria[];
  porId: Map<string, Bombeiro>;
  vigencias: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): AfastamentoResolvido[] {
  const { substituicoes, porId, vigencias, feriasGozo, equipe, dataPlantao } = params;
  const data = parseDataLocalISO(dataPlantao);
  if (Number.isNaN(data.getTime()) || !equipeEstaNoPlantao(equipe, data)) return [];

  const afastamentos: AfastamentoResolvido[] = [];
  for (const sub of substituicoes) {
    if (sub.tipo !== 'Afastamento' || sub.status !== 'Aprovada') continue;
    if (!estaNoPeriodoISO(dataPlantao, sub.dataInicio, sub.dataFim)) continue;
    const contexto = contextoAfastamentoNoPlantao({ sub, porId, vigencias, feriasGozo, dataPlantao });
    if (!contexto || contexto.equipePlantao !== equipe) continue;
    afastamentos.push(contexto);
  }
  return afastamentos;
}

/** Mesma resolução dos extras da diária, disponível também para o quadro de efetivos. */
export function montarExtrasAfastamentoDoDia(params: {
  bombeiros: Bombeiro[];
  substituicoes: SubstituicaoTemporaria[];
  vigencias: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): ExtraAfastamentoResolvido[] {
  const porId = new Map(params.bombeiros.filter(b => !b.dataDesligamento).map(b => [b.id, b]));
  const extras = montarExtrasAfastamentoResolvidos({ ...params, porId });
  return [...new Map(extras.map(extra => [extra.substituto.id, extra])).values()];
}

function montarExtrasAfastamentoResolvidos(params: {
  substituicoes: SubstituicaoTemporaria[];
  porId: Map<string, Bombeiro>;
  vigencias: VigenciaSubstituicao[];
  feriasGozo?: FeriasGozo[];
  equipe: string;
  dataPlantao: string;
}): ExtraAfastamentoResolvido[] {
  const { substituicoes, porId, vigencias, feriasGozo, equipe, dataPlantao } = params;
  const data = parseDataLocalISO(dataPlantao);
  if (Number.isNaN(data.getTime()) || !equipeEstaNoPlantao(equipe, data)) return [];

  const extras: ExtraAfastamentoResolvido[] = [];
  for (const sub of substituicoes) {
    if (sub.tipo !== 'Afastamento' || sub.status !== 'Aprovada') continue;
    if (!estaNoPeriodoISO(dataPlantao, sub.dataInicio, sub.dataFim)) continue;
    for (const elo of sub.cadeiaSubstituicao || []) {
      if (elo.tipo !== 'extra') continue;
      if (!mesmoDiaISO(elo.dataPlantao || '', dataPlantao)) continue;

      const contexto = contextoAfastamentoNoPlantao({
        sub,
        porId,
        vigencias,
        feriasGozo,
        dataPlantao: elo.dataPlantao || dataPlantao,
      });
      const equipePlantao = elo.equipePlantao || elo.funcionarioEquipe || contexto?.equipePlantao || '';
      if (equipePlantao && equipePlantao !== equipe) continue;

      const ausente = porId.get(elo.funcionarioId || sub.funcionarioId) || contexto?.ausente;
      const substituto = porId.get(elo.substitutoId || elo.pessoaId || sub.substitutoId);
      if (!ausente || !substituto || ausente.id === substituto.id) continue;

      extras.push({
        ausente,
        substituto,
        cargoAusente: elo.funcionarioCargo || contexto?.cargoAusente || sub.funcionarioCargo || ausente.cargo,
        cargoExercido: elo.cargoExercido || elo.cargoVacante || contexto?.cargoAusente || sub.funcionarioCargo || ausente.cargo,
        equipePlantao: equipePlantao || equipe,
      });
    }
  }
  return extras;
}
