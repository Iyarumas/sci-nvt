import type { VigenciaSubstituicao } from '../services/vigenciaSubstituicaoService';
import { gerarEscalaMensal } from '../services/escalaMensalGenerator';
import type { Bombeiro, Cargo } from '../types/bombeiro';
import type { EscalaMensalCompleta, EscalaMensalConfig, FuncaoPessoa, FuncaoVeiculo, PessoaEscala, Veiculo } from '../types/escalaMensal';
import { LOCAIS_FAXINA, RESPONSABILIDADES_MENSAIS } from '../types/escalaMensal';
import type { FeriasGozo } from '../types/ferias';
import { estaNoPeriodoISO, formatarDataBR } from './datas';
import { montarEfetivoMensal, type EfetivoMensalEntry } from './efetivoMensal';
import { equipesNoDia, horarioPlantaoPorEquipe } from './equipes';
import { semAcento, type EscalaLida, type VagaEscala } from './escalaPdfLeitura';
import { validarCursoParaFuncao } from './validacaoCursos';

/**
 * Confere a escala lida do PDF com o efetivo do mês: férias e quem cobre, pessoas, funções, dias, rádio e
 * conservação. Trocas de serviço e substituições temporárias ficam de fora: valem para dias soltos e entram
 * depois, por cima da escala mensal.
 */

export type AreaConferencia = 'Férias' | 'Pessoas' | 'Funções' | 'Noites' | 'Rádio' | 'Conservação';

export interface ItemConferencia {
  area: AreaConferencia;
  onde?: string;
  problema: string;
  comoArrumar?: string;
}

export interface ResultadoConferencia {
  equipe: string;
  mes: number;
  ano: number;
  /** Bloqueiam a confirmação. */
  erros: ItemConferencia[];
  /** Só avisam. */
  avisos: ItemConferencia[];
  /** Nomes da escala que não existem no cadastro (ou servem para mais de uma pessoa). */
  nomesSemPessoa: string[];
  /** Só vem quando não há erro. */
  completa: EscalaMensalCompleta | null;
}

const VAGAS: { vaga: VagaEscala; rotulo: string; cargo: Cargo; funcao: FuncaoPessoa }[] = [
  { vaga: 'crs.BaMc', rotulo: 'CRS · BA-MC', cargo: 'BA-MC', funcao: 'ba-mc' },
  { vaga: 'crs.BaLr', rotulo: 'CRS · BA-LR', cargo: 'BA-LR', funcao: 'lider' },
  { vaga: 'crs.Ba2-1', rotulo: 'CRS · BA-2', cargo: 'BA-2', funcao: 'ba-2' },
  { vaga: 'crs.Ba2-2', rotulo: 'CRS · BA-2', cargo: 'BA-2', funcao: 'ba-2' },
  { vaga: 'cciF2.BaMc', rotulo: 'CCI F2 · BA-MC', cargo: 'BA-MC', funcao: 'ba-mc' },
  { vaga: 'cciF2.BaCe', rotulo: 'CCI F2 · BA-CE', cargo: 'BA-CE', funcao: 'chefe' },
  { vaga: 'cciF2.Ba2', rotulo: 'CCI F2 · BA-2', cargo: 'BA-2', funcao: 'ba-2' },
  { vaga: 'cciF3.BaMc', rotulo: 'CCI F3 · BA-MC', cargo: 'BA-MC', funcao: 'ba-mc' },
  { vaga: 'cciF3.Ba2-1', rotulo: 'CCI F3 · BA-2', cargo: 'BA-2', funcao: 'ba-2' },
  { vaga: 'cciF3.Ba2-2', rotulo: 'CCI F3 · BA-2', cargo: 'BA-2', funcao: 'ba-2' },
];
const CARGOS_DA_ESCALA = ['BA-CE', 'BA-LR', 'BA-MC', 'BA-2', 'BA-RE'];
const EQUIPES = ['Alfa', 'Bravo', 'Charlie', 'Delta'];
const cargoBase = (cargo: string) => (cargo === 'BA-RE' ? 'BA-2' : cargo);
const chaveNome = (nome: string) => semAcento(nome).replace(/[^A-Z0-9]+/g, ' ').trim();
const doisDigitos = (n: number) => String(n).padStart(2, '0');

function diasDaEquipe(equipe: string, mes: number, ano: number): number[] {
  const total = new Date(ano, mes, 0).getDate();
  return Array.from({ length: total }, (_, i) => i + 1)
    .filter(dia => (equipesNoDia(new Date(ano, mes - 1, dia, 12)) as readonly string[]).includes(equipe));
}

/** A equipe não vem escrita na escala: sai do horário (dia ou noite) e das datas de plantão. */
export function identificarEquipe(lida: EscalaLida): string {
  const dias = lida.radio.filter(n => n.mes === lida.mes).map(n => n.dia);
  const candidatas = EQUIPES
    .filter(equipe => horarioPlantaoPorEquipe(equipe).horarioInicio === lida.horarioInicio)
    .map(equipe => {
      const daEquipe = new Set(diasDaEquipe(equipe, lida.mes, lida.ano));
      return { equipe, certas: dias.filter(d => daEquipe.has(d)).length };
    })
    .sort((a, b) => b.certas - a.certas);
  const [melhor, segunda] = candidatas;
  return melhor && melhor.certas > dias.length / 2 && melhor.certas !== segunda?.certas ? melhor.equipe : '';
}

function lista(nomes: string[]): string {
  return nomes.length < 2 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
}

export function conferirEscala(params: {
  lida: EscalaLida;
  /** Cadastro com ativos e inativos. */
  bombeiros: Bombeiro[];
  feriasGozo: FeriasGozo[];
  vigencias: VigenciaSubstituicao[];
  /** Nome da escala → id, quando a pessoa foi escolhida à mão. */
  escolhidos?: Record<string, string>;
  /** Equipe escolhida à mão quando não deu para identificar. */
  equipe?: string;
  configId: string;
  createdAt?: string;
}): ResultadoConferencia {
  const { lida, feriasGozo, escolhidos = {} } = params;
  const { mes, ano } = lida;
  const equipe = params.equipe || identificarEquipe(lida);
  const erros: ItemConferencia[] = [];
  const avisos: ItemConferencia[] = [];
  const nomesSemPessoa = new Set<string>();
  const resultado = (completa: EscalaMensalCompleta | null): ResultadoConferencia => ({
    equipe, mes, ano, erros, avisos, nomesSemPessoa: [...nomesSemPessoa], completa,
  });
  if (!equipe) return resultado(null);

  const ativos = params.bombeiros.filter(b => !b.dataDesligamento);
  const porId = new Map(ativos.map(b => [b.id, b]));
  const dataDoDia = (dia: number) => `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
  const diaMes = (data: string) => formatarDataBR(data).slice(0, 5);

  // ---- Noites -------------------------------------------------------------------------------------------
  const dias = diasDaEquipe(equipe, mes, ano);
  const diasLidos = new Set(lida.radio.filter(n => n.mes === mes).map(n => n.dia));
  const sobrando = lida.radio.filter(n => n.mes !== mes || !dias.includes(n.dia));
  const faltando = dias.filter(d => !diasLidos.has(d));
  if (sobrando.length) {
    erros.push({
      area: 'Noites',
      problema: `A escala tem plantão em ${lista(sobrando.map(n => `${doisDigitos(n.dia)}/${doisDigitos(n.mes)}`))}, e a ${equipe} não trabalha nesses dias.`,
      comoArrumar: 'Corrija os dias no sistema da escala e gere outro PDF.',
    });
  }
  if (faltando.length) {
    erros.push({
      area: 'Noites',
      problema: `Falta a escala de rádio de ${lista(faltando.map(d => `${doisDigitos(d)}/${doisDigitos(mes)}`))}, que são plantões da ${equipe}.`,
      comoArrumar: 'Complete os dias no sistema da escala e gere outro PDF.',
    });
  }

  // ---- Efetivo do mês, plantão a plantão, sem as substituições temporárias -------------------------------
  const temporaria = (v: VigenciaSubstituicao) => v.motivo === 'substituicao' || v.motivo === 'afastamento';
  const cadeiasTemporarias = new Set(params.vigencias.filter(v => temporaria(v) && v.feriasId).map(v => v.feriasId));
  const vigencias = params.vigencias.filter(v => !temporaria(v) && !(v.feriasId && cadeiasTemporarias.has(v.feriasId)));
  const comTemporaria = new Set(params.vigencias
    .filter(v => v.ativa && (temporaria(v) || (v.feriasId && cadeiasTemporarias.has(v.feriasId)))
      && dias.some(d => estaNoPeriodoISO(dataDoDia(d), v.dataInicio, v.dataFim)))
    .flatMap(v => [v.substitutoId, v.funcionarioOriginalId]));

  const efetivoNoDia = new Map(dias.map(dia => [dia, montarEfetivoMensal({
    bombeiros: ativos, feriasGozo, vigencias, equipe, mes, ano, dataReferencia: dataDoDia(dia),
  }).filter(e => CARGOS_DA_ESCALA.includes(e.cargoExercido))]));

  // ---- Quem é quem ---------------------------------------------------------------------------------------
  const noEfetivo = new Set([...efetivoNoDia.values()].flat().map(e => e.bombeiro.id));
  const cachePessoa = new Map<string, Bombeiro | null>();
  function pessoa(nome: string): Bombeiro | null {
    const chave = chaveNome(nome);
    if (!chave) return null;
    const guardada = cachePessoa.get(chave);
    if (guardada !== undefined) return guardada;
    const iguais = ativos.filter(b => chaveNome(b.nomeGuerra) === chave);
    const doEfetivo = iguais.filter(b => noEfetivo.has(b.id));
    const daEquipe = iguais.filter(b => b.equipe === equipe);
    const achada = porId.get(escolhidos[nome] || '')
      ?? [doEfetivo, daEquipe, iguais].find(grupo => grupo.length === 1)?.[0] ?? null;
    cachePessoa.set(chave, achada);
    if (!achada) {
      nomesSemPessoa.add(nome);
      const inativo = params.bombeiros.some(b => b.dataDesligamento && chaveNome(b.nomeGuerra) === chave);
      erros.push({
        area: 'Pessoas',
        onde: nome,
        problema: iguais.length > 1
          ? `Há mais de uma pessoa com o nome ${nome} no cadastro.`
          : inativo ? `${nome} está inativo no cadastro.` : `Não encontrei ${nome} entre os ativos do cadastro.`,
        comoArrumar: inativo && !iguais.length ? 'Tire a pessoa da escala e gere outro PDF.' : 'Escolha abaixo quem é, ou corrija o nome de guerra no cadastro.',
      });
    }
    return achada;
  }

  // ---- Viaturas ------------------------------------------------------------------------------------------
  const ocupantes = new Map<VagaEscala, Bombeiro>();
  const vagaDaPessoa = new Map<string, VagaEscala>();
  for (const { vaga, rotulo } of VAGAS) {
    const nome = lida.vagas[vaga];
    if (!nome) {
      erros.push({ area: 'Funções', onde: rotulo, problema: 'Não há ninguém nesta função na escala.', comoArrumar: 'Complete a viatura no sistema da escala.' });
      continue;
    }
    const quem = pessoa(nome);
    if (!quem) continue;
    if (vagaDaPessoa.has(quem.id)) {
      erros.push({ area: 'Funções', onde: rotulo, problema: `${quem.nomeGuerra} aparece em duas funções.`, comoArrumar: 'Deixe a pessoa em uma função só.' });
      continue;
    }
    ocupantes.set(vaga, quem);
    vagaDaPessoa.set(quem.id, vaga);
  }

  // ---- Férias escritas na escala ---------------------------------------------------------------------------
  const nomeMes = `${doisDigitos(mes)}/${ano}`;
  const gozoNoMes = (id: string) => feriasGozo.find(g => g.funcionarioId === id && dias.some(d => estaNoPeriodoISO(dataDoDia(d), g.dataInicio, g.dataFim)));
  const feriasDaEscala = lida.ferias.map(pessoa).filter((b): b is Bombeiro => !!b);
  const jaApontados = new Set<string>();
  for (const b of feriasDaEscala) {
    if (gozoNoMes(b.id)) continue;
    jaApontados.add(b.id);
    erros.push({
      area: 'Férias',
      onde: b.nomeGuerra,
      problema: `Na escala, ${b.nomeGuerra} está de férias. No sistema, não há férias lançadas para essa pessoa em ${nomeMes}.`,
      comoArrumar: 'Lance as férias no sistema ou corrija a escala.',
    });
  }

  // ---- Viaturas x efetivo ----------------------------------------------------------------------------------
  // As férias podem pegar só parte do mês, e a escala mostra uma composição só.
  const composicoes = new Map<string, { dias: number[]; efetivo: EfetivoMensalEntry[] }>();
  for (const [dia, efetivo] of efetivoNoDia) {
    const chave = efetivo.map(e => `${e.bombeiro.id}:${e.cargoExercido}`).sort().join('|');
    const composicao = composicoes.get(chave);
    if (composicao) composicao.dias.push(dia);
    else composicoes.set(chave, { dias: [dia], efetivo });
  }

  function comparar(composicao: { dias: number[]; efetivo: EfetivoMensalEntry[] }) {
    const problemas: ItemConferencia[] = [];
    const leves: ItemConferencia[] = [];
    const dataRef = dataDoDia(composicao.dias[0]);
    for (const { vaga, rotulo, cargo, funcao } of VAGAS) {
      const quem = ocupantes.get(vaga);
      if (!quem) continue;
      const entrada = composicao.efetivo.find(e => e.bombeiro.id === quem.id);
      if (!entrada) {
        if (comTemporaria.has(quem.id)) {
          leves.push({ area: 'Pessoas', onde: rotulo, problema: `${quem.nomeGuerra} tem substituição temporária lançada neste mês. Ela não entra na conferência.` });
          continue;
        }
        const gozo = feriasGozo.find(g => g.funcionarioId === quem.id && estaNoPeriodoISO(dataRef, g.dataInicio, g.dataFim));
        problemas.push(gozo ? {
          area: 'Férias',
          onde: rotulo,
          problema: `${quem.nomeGuerra} está na escala, mas no sistema está de férias de ${formatarDataBR(gozo.dataInicio)} a ${formatarDataBR(gozo.dataFim)}.`,
          comoArrumar: 'Troque por quem está cobrindo ou corrija as férias no sistema.',
        } : {
          area: 'Pessoas',
          onde: rotulo,
          problema: quem.equipe === equipe
            ? `${quem.nomeGuerra} não está no efetivo da ${equipe} neste mês.`
            : `${quem.nomeGuerra} é da equipe ${quem.equipe || '(sem equipe)'} e não está cobrindo férias na ${equipe} neste mês.`,
          comoArrumar: 'Lance no sistema quem essa pessoa está cobrindo nas férias ou corrija a escala.',
        });
        continue;
      }
      if (cargoBase(entrada.cargoExercido) !== cargo) {
        problemas.push({
          area: 'Funções',
          onde: rotulo,
          problema: `${quem.nomeGuerra} está como ${cargo} na escala. No sistema, está como ${entrada.cargoExercido}${entrada.substituindo ? `, cobrindo ${entrada.substituindo.nome}` : ''}.`,
          comoArrumar: 'Acerte quem cobre as férias no sistema ou a função na escala.',
        });
        continue;
      }
      const curso = validarCursoParaFuncao(quem, cargo, funcao === 'ba-mc' ? (vaga.startsWith('crs') ? 'crs' : 'cci') : undefined);
      if (curso?.nivel === 'bloqueado') {
        problemas.push({ area: 'Funções', onde: rotulo, problema: curso.mensagem, comoArrumar: 'Atualize o cadastro da pessoa ou troque a função na escala.' });
      }
    }
    const deFora = composicao.efetivo.filter(e => !vagaDaPessoa.has(e.bombeiro.id) && !jaApontados.has(e.bombeiro.id));
    for (const entrada of deFora) {
      const item: ItemConferencia = {
        area: 'Pessoas',
        onde: entrada.bombeiro.nomeGuerra,
        problema: `${entrada.bombeiro.nomeGuerra} está no efetivo da ${equipe} no sistema (${entrada.cargoExercido}), mas não aparece nas viaturas da escala.`,
        comoArrumar: 'Coloque a pessoa na escala ou lance as férias no sistema.',
      };
      // Com alguém sem identificar, é provável que seja a mesma pessoa: não repete o problema.
      if (nomesSemPessoa.size || composicao.efetivo.length > VAGAS.length || comTemporaria.has(entrada.bombeiro.id)) leves.push(item);
      else problemas.push(item);
    }
    return { composicao, problemas, leves };
  }

  const comparadas = [...composicoes.values()].sort((a, b) => b.dias.length - a.dias.length).map(comparar);
  // Vale a composição da maior parte do mês. Se a escala já mostra as férias, aceita a de parte do mês.
  const escolhida = comparadas[0]?.problemas.length && lida.ferias.length
    ? comparadas.find(c => !c.problemas.length) ?? comparadas[0]
    : comparadas[0];
  if (escolhida) {
    erros.push(...escolhida.problemas);
    avisos.push(...escolhida.leves);
  }

  // ---- Rádio ---------------------------------------------------------------------------------------------
  const horario = horarioPlantaoPorEquipe(equipe);
  const contagem = new Map<string, number>();
  for (const noite of lida.radio) {
    for (const h of [noite.horarios[0], noite.horarios.at(-1)]) {
      const id = h?.nome ? pessoa(h.nome)?.id : '';
      if (id) contagem.set(id, (contagem.get(id) || 0) + 1);
    }
  }
  const comunicante = porId.get([...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] || '');
  const naoIdentificado = new Set<string>();
  for (const noite of lida.radio) {
    const quando = `${doisDigitos(noite.dia)}/${doisDigitos(noite.mes)}`;
    const vistos = new Map<string, string>();
    const { horarios } = noite;
    const seguidos = horarios.length > 2 && horarios[0].inicio === horario.horarioInicio && horarios.at(-1)!.fim === horario.horarioTermino
      && horarios.every((h, i) => i === 0 || h.inicio === horarios[i - 1].fim);
    if (!seguidos) {
      erros.push({
        area: 'Rádio', onde: quando,
        problema: `Os horários do rádio não cobrem o plantão inteiro (${horario.horarioInicio} às ${horario.horarioTermino}) sem falha.`,
        comoArrumar: 'Corrija os horários no sistema da escala.',
      });
    }
    horarios.forEach((h, i) => {
      const onde = `${quando} · ${h.inicio}–${h.fim}`;
      if (!h.nome) {
        erros.push({ area: 'Rádio', onde, problema: 'Ninguém no rádio neste horário.', comoArrumar: 'Coloque uma pessoa na escala.' });
        return;
      }
      const quem = pessoa(h.nome);
      if (!quem) return;
      if (!vagaDaPessoa.has(quem.id)) {
        if (naoIdentificado.has(`${quando}${quem.id}`)) return;
        naoIdentificado.add(`${quando}${quem.id}`);
        erros.push({
          area: 'Rádio', onde,
          problema: gozoNoMes(quem.id)
            ? `${quem.nomeGuerra} está no rádio, mas está de férias neste mês.`
            : `${quem.nomeGuerra} está no rádio, mas não está nas viaturas da escala.`,
          comoArrumar: 'Troque por quem está no efetivo do mês.',
        });
        return;
      }
      const fixo = i === 0 || i === horarios.length - 1;
      if (fixo) {
        if (comunicante && quem.id !== comunicante.id) {
          erros.push({
            area: 'Rádio', onde,
            problema: `${quem.nomeGuerra} está no horário fixo da central, que neste mês é de ${comunicante.nomeGuerra}.`,
            comoArrumar: 'Corrija o primeiro ou o último horário da noite.',
          });
        }
        return;
      }
      const antes = vistos.get(quem.id);
      if (antes) avisos.push({ area: 'Rádio', onde, problema: `${quem.nomeGuerra} já está no rodízio desta noite, às ${antes}.` });
      vistos.set(quem.id, h.inicio);
    });
    const semHorario = [...vagaDaPessoa].filter(([id, vaga]) => vaga !== 'cciF2.BaCe' && vaga !== 'crs.BaLr' && !vistos.has(id));
    if (semHorario.length && !nomesSemPessoa.size && horarios.length - 2 >= VAGAS.length - 2) {
      avisos.push({ area: 'Rádio', onde: quando, problema: `${lista(semHorario.map(([id]) => porId.get(id)!.nomeGuerra))} sem horário no rodízio desta noite.` });
    }
  }

  // ---- Conservação -----------------------------------------------------------------------------------------
  const refDe = (b: Bombeiro) => ({ pessoaNome: b.nome || b.nomeCompleto, pessoaNomeGuerra: b.nomeGuerra });
  const conferirLocal = (local: string, nome: string): Bombeiro | null => {
    const quem = pessoa(nome);
    if (quem && !vagaDaPessoa.has(quem.id)) {
      erros.push({ area: 'Conservação', onde: local, problema: `${quem.nomeGuerra} não está nas viaturas da escala.`, comoArrumar: 'Troque por quem está no efetivo do mês.' });
      return null;
    }
    return quem;
  };
  const faxina = LOCAIS_FAXINA.flatMap(local => {
    const lido = lida.conservacao.find(c => c.local === local);
    if (!lido) {
      erros.push({ area: 'Conservação', onde: local, problema: 'Não há ninguém neste local na escala.', comoArrumar: 'Complete a conservação no sistema da escala.' });
      return [];
    }
    const quem = conferirLocal(local, lido.nome);
    return quem ? [{ local: local as string, ...refDe(quem) }] : [];
  });
  const responsabilidades = lida.responsabilidades.flatMap(r => {
    const quem = conferirLocal(r.descricao, r.nome);
    return quem ? [{ descricao: r.descricao, id: quem.id, ...refDe(quem) }] : [];
  });
  for (const descricao of RESPONSABILIDADES_MENSAIS.slice(0, 2)) {
    if (!lida.responsabilidades.some(r => r.descricao === descricao)) {
      avisos.push({ area: 'Conservação', onde: descricao, problema: 'Não vem na escala. Fica com a pessoa que o nosso sistema já colocaria.' });
    }
  }

  if (erros.length || !escolhida || !comunicante) return resultado(null);

  // ---- Monta a escala no nosso modelo ------------------------------------------------------------------------
  const montarPessoa = (b: Bombeiro, vaga: VagaEscala): PessoaEscala => {
    const [veiculo, funcaoNoVeiculo] = vaga.split('.') as [Veiculo, FuncaoVeiculo];
    return {
      id: b.id, nome: b.nome || b.nomeCompleto, nomeGuerra: b.nomeGuerra,
      funcao: VAGAS.find(v => v.vaga === vaga)!.funcao, veiculo, funcaoNoVeiculo, isRadioFixo: b.id === comunicante.id,
    };
  };
  const pessoas = VAGAS.map(({ vaga }) => montarPessoa(ocupantes.get(vaga)!, vaga));

  // Nos plantões fora do período das férias, cada vaga volta para quem o sistema tem nela naquele dia.
  const ocupantesNoDia = new Map<number, Map<VagaEscala, Bombeiro>>();
  const mudancas = new Map<string, number[]>();
  for (const dia of dias) {
    const doDia = new Map(ocupantes);
    if (!escolhida.composicao.dias.includes(dia)) {
      const efetivo = efetivoNoDia.get(dia) || [];
      for (const { vaga, cargo } of VAGAS) {
        const daEscala = ocupantes.get(vaga)!;
        const referencia = escolhida.composicao.efetivo.find(e => e.bombeiro.id === daEscala.id);
        if (!referencia) continue;
        const donoDaVaga = referencia.substituindo?.id || daEscala.id;
        const atual = efetivo.find(e => (e.substituindo?.id || e.bombeiro.id) === donoDaVaga && cargoBase(e.cargoExercido) === cargo);
        if (!atual || atual.bombeiro.id === daEscala.id) continue;
        doDia.set(vaga, atual.bombeiro);
        const texto = `${atual.bombeiro.nomeGuerra} no lugar de ${daEscala.nomeGuerra}`;
        mudancas.set(texto, [...(mudancas.get(texto) || []), dia]);
      }
      // Se a troca deixaria alguém repetido, mantém a escala como veio.
      if (new Set([...doDia.values()].map(b => b.id)).size < doDia.size) ocupantes.forEach((b, vaga) => doDia.set(vaga, b));
    }
    ocupantesNoDia.set(dia, doDia);
  }
  for (const [texto, emDias] of mudancas) {
    avisos.push({
      area: 'Férias',
      onde: lista(emDias.map(d => diaMes(dataDoDia(d)))),
      problema: `Pelas férias do sistema, entra ${texto}. A escala será salva assim nesses plantões, inclusive no rádio.`,
    });
  }

  const ref = (b: Bombeiro) => ({ id: b.id, ...refDe(b) });
  const primeira = lida.radio[0].horarios.slice(1, -1).map(h => ref(pessoa(h.nome)!));
  const config: EscalaMensalConfig = {
    id: params.configId, equipe, mes, ano, paridade: dias[0] % 2 === 0 ? 'par' : 'impar', pessoas,
    faxinaManualModo: 'livre', faxinaManual: faxina, responsabilidadesManual: responsabilidades,
    radioManual: { modo: 'inversa', importada: true, comunicante: ref(comunicante), antesMeiaNoite: primeira.slice(0, 4), depoisMeiaNoite: primeira.slice(4) },
    createdAt: params.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const gerada = gerarEscalaMensal(config, {
    pessoasNoPlantao: data => VAGAS.map(({ vaga }) => montarPessoa(ocupantesNoDia.get(Number(data.slice(8)))!.get(vaga)!, vaga)),
  });
  return resultado({
    ...gerada,
    // O rádio é copiado da escala, sem gerar de novo: quem decide a ordem do rodízio é ela.
    paradas: gerada.paradas.map(parada => {
      const noite = lida.radio.find(n => n.dia === parada.dia)!;
      const doDia = ocupantesNoDia.get(parada.dia)!;
      return {
        ...parada,
        radio: noite.horarios.map((h, i) => ({
          horario: h.inicio,
          horarioFim: h.fim,
          ...refDe(doDia.get(vagaDaPessoa.get(pessoa(h.nome)!.id)!)!),
          fixo: i === 0 || i === noite.horarios.length - 1,
        })),
      };
    }),
  });
}
