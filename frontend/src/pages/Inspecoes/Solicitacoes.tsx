import { useState, useEffect, useMemo } from 'react';
import { ClipboardList, Plus, ArrowLeft, Clock, CalendarDays, Users, FileText, ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer';
import { PageTitle } from '../../components/layout/PageTitle';
import { useContextoOperacional } from '../../hooks/useContextoOperacional';
import { atualizarConferencia, excluirConferencia, listarConferencias } from '../../services/conferenciaService';
import { listarBombeirosSemFoto } from '../../services/bombeiroService';
import { usePessoasAuditoria } from '../../hooks/usePessoasAuditoria';
import type { Conferencia } from '../../types/conferencia';
import type { Bombeiro, Equipe } from '../../types/bombeiro';
import { EQUIPE_OPTIONS } from '../../types/bombeiro';
import { dataLocalISO, formatarDataBR, formatarDataHoraBR, hojeLocalISO, parseDataLocalISO } from '../../utils/datas';
import { PageTour } from '../../components/ui/PageTour';
import { PrePreenchimentoSelect } from '../../components/ui/PrePreenchimentoSelect';
import { dataDoPlantaoAtual, dataPlantaoDoRegistro, dataTurnoCorrigida, filtroDoPlantao, registroNoPlantao } from '../../utils/plantaoRegistros';
import { resumoAuditoria } from '../../utils/auditoria';

const EQUIPES_SOLICITACAO = EQUIPE_OPTIONS.filter(eq => eq !== 'Ferista' && eq !== 'Embaixador');

const inputClass = 'rounded-xl border border-graphite-300/60 bg-white/70 px-3 py-2.5 text-sm backdrop-blur-sm transition-all duration-200 hover:border-graphite-300/70 focus:border-aviation-500/50 focus:bg-white focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:hover:border-graphite-500 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated dark:focus:ring-aviation-400/10 dark:placeholder:text-graphite-500 dark:scheme-dark';
const inputForm = 'w-full rounded-xl border border-graphite-300/60 bg-white/70 px-3 py-2.5 text-sm backdrop-blur-sm transition-all duration-200 hover:border-graphite-300/70 focus:border-aviation-500/50 focus:bg-white focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:hover:border-graphite-500 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated dark:focus:ring-aviation-400/10 dark:placeholder:text-graphite-500 dark:scheme-dark';

const MESES = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const ANOS = Array.from({ length: 5 }, (_, i) => (new Date().getFullYear() - i).toString());

const SOLICITACOES_TOUR_STEPS = [
  {
    selector: 'main h1',
    title: 'Solicitações',
    body: 'Esta página registra solicitações feitas durante o plantão.',
    detail: 'Use para pedidos de manutenção, reposição, apoio ou qualquer demanda que precisa ficar documentada e ser puxada nos registros do dia.',
  },
  {
    selector: 'main button',
    title: 'Nova solicitação',
    body: 'O botão Nova Solicitação abre o formulário da demanda.',
    detail: 'Preencha data, data do turno, hora, equipe, tipo de solicitação e descrição detalhada.',
  },
  {
    selector: 'main input, main select, main textarea',
    title: 'Campos da solicitação',
    body: 'A data do turno indica em qual plantão a solicitação deve aparecer.',
    detail: 'A descrição deve conter o que foi solicitado, motivo, local e qualquer informação necessária para acompanhamento posterior.',
  },
  {
    selector: 'main select, main input',
    title: 'Filtros',
    body: 'Na lista, filtre por mês/ano ou por período e por equipe.',
    detail: 'Isso ajuda a conferir solicitações de um plantão, de um mês ou de uma equipe específica.',
  },
  {
    selector: 'main .space-y-2',
    title: 'Cards de solicitações',
    body: 'Cada card mostra o tipo, equipe, data/hora, turno e responsável pelo registro.',
    detail: 'Clique para abrir a descrição. Quem tem permissão da equipe pode editar ou excluir a solicitação.',
  },
];

export function Solicitacoes() {
  const { user, contexto, canManageGlobal, canManageEquipe, equipeEfetiva } = useContextoOperacional();
  // Central (comunicante): só os registros da equipe dela no plantão em andamento; os demais veem todos.
  const ehCentral = !!contexto.isComunicante && !!equipeEfetiva;
  const dataPlantaoCentral = ehCentral ? dataDoPlantaoAtual(equipeEfetiva as string) : '';

  const [modo, setModo] = useState<'lista' | 'form'>('lista');
  const [data, setData] = useState(hojeLocalISO());
  const [dataTurno, setDataTurno] = useState(hojeLocalISO());
  /** A data do turno acompanha data, hora e equipe (equipe da noite, de madrugada: a véspera) até ser mudada à mão. */
  const [turnoManual, setTurnoManual] = useState(false);
  const [hora, setHora] = useState(new Date().toTimeString().split(':').slice(0, 2).join(':'));
  const [equipe, setEquipe] = useState<Equipe | ''>('');
  const [tipoSolicitacao, setTipoSolicitacao] = useState('');
  const [descricao, setDescricao] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editando, setEditando] = useState<Conferencia | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const [registros, setRegistros] = useState<any[]>([]);
  const [bombeiros, setBombeiros] = useState<Bombeiro[]>([]);
  const pessoasAuditoria = usePessoasAuditoria(bombeiros);
  const [filtroEquipe, setFiltroEquipe] = useState<Equipe | ''>('');
  const [filterMode, setFilterMode] = useState<'mes-ano' | 'periodo'>('mes-ano');
  const [filtroMes, setFiltroMes] = useState((new Date().getMonth() + 1).toString());
  const [filtroAno, setFiltroAno] = useState(new Date().getFullYear().toString());
  const [dataInicio, setDataInicio] = useState('');
  const [dataFinal, setDataFinal] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => { carregar(); }, [ehCentral, equipeEfetiva, dataPlantaoCentral]);

  useEffect(() => {
    if (!canManageGlobal && equipeEfetiva) setEquipe(equipeEfetiva);
  }, [canManageGlobal, equipeEfetiva]);

  useEffect(() => {
    if (turnoManual) return;
    const turno = dataPlantaoDoRegistro(equipe || equipeEfetiva || '', data, hora);
    if (turno) setDataTurno(turno);
  }, [turnoManual, equipe, equipeEfetiva, data, hora]);

  async function carregar() {
    const [c, b] = await Promise.all([
      listarConferencias(ehCentral ? filtroDoPlantao(equipeEfetiva as string, dataPlantaoCentral) : undefined),
      // A central só precisa do nome da conta que lançou: não lê o cadastro dos bombeiros.
      ehCentral ? [] : listarBombeirosSemFoto(),
    ]);
    setRegistros(c.filter(r => r.tipo === 'Solicitação'));
    setBombeiros(b);
  }

  const filtrados = useMemo(() => {
    let lista = registros;
    if (ehCentral) {
      return lista
        .filter(r => registroNoPlantao({
          data: r.dataConferencia, hora: (r.dataConferencia || '').slice(11, 16), equipeRegistro: r.equipe,
          equipe: equipeEfetiva as string, dataPlantao: dataPlantaoCentral, dataTurno: r.dataProximaInspecao,
        }))
        .sort((a, b) => (b.dataConferencia || '').localeCompare(a.dataConferencia || ''));
    }

    if (filtroEquipe) {
      lista = lista.filter(r => r.equipe === filtroEquipe);
    }

    if (filterMode === 'mes-ano') {
      if (filtroAno) lista = lista.filter(r => r.dataConferencia?.startsWith(filtroAno));
      if (filtroMes) lista = lista.filter(r => (parseDataLocalISO(r.dataConferencia).getMonth() + 1).toString() === filtroMes);
    } else {
      if (dataInicio) lista = lista.filter(r => r.dataConferencia >= dataInicio);
      if (dataFinal) lista = lista.filter(r => r.dataConferencia <= dataFinal + 'T23:59:59');
    }

    return lista.sort((a, b) => (b.dataConferencia || '').localeCompare(a.dataConferencia || ''));
  }, [registros, filtroEquipe, filterMode, filtroMes, filtroAno, dataInicio, dataFinal, ehCentral, equipeEfetiva, dataPlantaoCentral]);

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !data || !dataTurno || !hora || !equipe || !tipoSolicitacao.trim() || !descricao.trim()) return;
    const equipeAlvo = canManageGlobal ? equipe : equipeEfetiva;
    if (!canManageEquipe(equipeAlvo)) {
      alert('Você só pode registrar solicitações para sua equipe efetiva.');
      return;
    }
    if (editando?.id && !canManageEquipe(editando.equipe)) {
      alert('Você só pode editar solicitações da sua equipe efetiva.');
      return;
    }
    setSaving(true);
    try {
      const { criarConferencia } = await import('../../services/conferenciaService');
      const dataHora = `${data}T${hora}:00`;
      if (editando?.id) {
        await atualizarConferencia(editando.id, {
          itemNome: tipoSolicitacao.trim(),
          dataConferencia: dataHora,
          equipe: equipeAlvo as Equipe,
          observacoes: descricao.trim(),
          dataProximaInspecao: dataTurno,
          updatedBy: user.username || '',
        });
      } else {
        await criarConferencia({
          tipo: 'Solicitação',
          itemId: '',
          itemNome: tipoSolicitacao.trim(),
          itemNumero: '',
          itemLocalizacao: '',
          dataConferencia: dataHora,
          inspetorUsername: user.username || '',
          inspetorNomeGuerra: user.name || user.username || '',
          inspetorCargo: '',
          equipe: equipeAlvo as Equipe,
          itens: [],
          resultadoFinal: 'Aprovado',
          observacoes: descricao.trim(),
          dataProximaInspecao: dataTurno,
          createdBy: user.username || '',
        });
      }
      setTipoSolicitacao('');
      setDescricao('');
      setEditando(null);
      setModo('lista');
      carregar();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  }

  function iniciarEdicao(r: any) {
    setEditando(r);
    setTipoSolicitacao(r.itemNome || '');
    setDescricao(r.observacoes || '');
    const d = r.dataConferencia ? new Date(r.dataConferencia) : new Date();
    setData(dataLocalISO(d));
    setHora(d.toTimeString().slice(0, 5));
    setDataTurno(dataTurnoCorrigida(r.equipe || '', dataLocalISO(d), d.toTimeString().slice(0, 5), r.dataProximaInspecao) || dataLocalISO(d));
    setTurnoManual(true);
    setEquipe(r.equipe || equipeEfetiva || '');
    setModo('form');
  }

  async function handleDelete(id: string) {
    const alvo = registros.find(r => r.id === id);
    if (!alvo || !canManageEquipe(alvo.equipe)) {
      alert('Você só pode excluir solicitações da sua equipe efetiva.');
      setConfirmDelete(null);
      return;
    }
    setDeleting(true);
    try {
      await excluirConferencia(id);
      setConfirmDelete(null);
      carregar();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao excluir');
    } finally {
      setDeleting(false);
    }
  }

  function podeGerenciar(r: any): boolean {
    return canManageEquipe(r.equipe);
  }

  return (
    <PageContainer>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-3">
        <PageTitle icon={ClipboardList} title="Solicitações" />
        {modo === 'lista' && (canManageGlobal || equipeEfetiva) && (
          <button onClick={() => { setEditando(null); setTipoSolicitacao(''); setDescricao(''); setData(hojeLocalISO()); setHora(new Date().toTimeString().slice(0, 5)); setTurnoManual(false); setModo('form'); }}
            className="mb-6 flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-aviation-500/20 transition-all hover:shadow-xl active:scale-[0.98]">
            <Plus className="h-4 w-4" /> Nova Solicitação
          </button>
        )}
      </div>

      {modo === 'form' ? (
        <form onSubmit={handleSalvar} className="max-w-4xl mx-auto space-y-5">
          <div className="mb-4 flex items-center gap-3">
            <button type="button" onClick={() => { setEditando(null); setModo('lista'); }}
              className="flex items-center gap-1 rounded-xl border border-graphite-300/60 bg-white/80 px-3 py-2 text-sm font-medium text-graphite-700 shadow-sm transition-all duration-200 hover:bg-graphite-50 dark:border-border-dark dark:bg-surface-card/80 dark:text-graphite-200">
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>
            <span className="text-lg font-bold text-graphite-900 dark:text-graphite-100">{editando ? 'Editar Solicitação' : 'Nova Solicitação'}</span>
          </div>

          <div className="rounded-2xl border border-graphite-200/60 bg-white/80 p-8 shadow-sm dark:border-border-dark dark:bg-surface-card">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-6">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                  <CalendarDays className="h-3.5 w-3.5" /> Data
                </label>
                <input type="date" value={data} onChange={e => {
                  setData(e.target.value);
                }} className={inputForm} required />
              </div>
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                  <CalendarDays className="h-3.5 w-3.5" /> Data do Turno
                </label>
                <input type="date" value={dataTurno} onChange={e => { setTurnoManual(true); setDataTurno(e.target.value); }} className={inputForm} required />
              </div>
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                  <Clock className="h-3.5 w-3.5" /> Hora
                </label>
                <input type="time" value={hora} onChange={e => setHora(e.target.value)} className={inputForm} required />
              </div>
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                  <Users className="h-3.5 w-3.5" /> Equipe
                </label>
                <select value={equipe} onChange={e => setEquipe(e.target.value as Equipe)} className={inputForm} disabled={!canManageGlobal} required>
                  <option value="">Selecione a equipe</option>
                  {EQUIPES_SOLICITACAO.filter(eq => canManageGlobal || eq === equipeEfetiva).map(eq => <option key={eq} value={eq}>{eq}</option>)}
                </select>
              </div>
            </div>

            <div className="mb-6">
              <PrePreenchimentoSelect
                tela="solicitacoes"
                tipoAtual={tipoSolicitacao}
                descricaoAtual={descricao}
                onAplicar={(tipo, texto) => { setTipoSolicitacao(tipo); setDescricao(texto); }}
                inputClassName={inputForm}
              />
            </div>

            <div className="mb-6">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                <FileText className="h-3.5 w-3.5" /> Tipo
              </label>
              <input value={tipoSolicitacao} onChange={e => setTipoSolicitacao(e.target.value)} className={inputForm} placeholder="Tipo da solicitação" required />
            </div>

            <div>
              <label className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-graphite-700 dark:text-graphite-300">
                <FileText className="h-4 w-4" /> Descrição da Solicitação
              </label>
              <textarea value={descricao} onChange={e => setDescricao(e.target.value)}
                className={inputForm + ' min-h-[200px] resize-y'} rows={8}
                placeholder="Descreva detalhadamente a solicitação..."
                required />
            </div>
          </div>

          <div className="flex items-center gap-3 justify-end">
            <button type="button" onClick={() => { setEditando(null); setModo('lista'); }}
              className="rounded-xl border border-graphite-300/60 bg-white/80 px-5 py-2.5 text-sm font-medium text-graphite-700 transition-colors hover:bg-graphite-50 dark:border-border-dark dark:bg-surface-card/80 dark:text-graphite-200">
              Cancelar
            </button>
            <button type="submit" disabled={saving || !data || !dataTurno || !hora || !equipe || !tipoSolicitacao.trim() || !descricao.trim()}
              className="rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-6 py-2.5 text-sm font-medium text-white shadow-lg shadow-aviation-500/20 transition-all hover:shadow-xl hover:from-aviation-500 hover:to-aviation-600 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none">
              {saving ? 'Salvando...' : (editando ? 'Salvar Alterações' : 'Registrar Solicitação')}
            </button>
          </div>
        </form>
      ) : (
        <>
          {ehCentral ? (
            <p className="mb-4 text-sm text-graphite-600 dark:text-graphite-300">
              Plantão da equipe <span className="font-semibold">{equipeEfetiva}</span> de <span className="font-semibold">{formatarDataBR(dataPlantaoCentral)}</span>
              {' · '}{filtrados.length} registro(s) deste plantão
            </p>
          ) : (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded-xl border border-graphite-300/60 bg-white/70 text-xs font-medium dark:border-border-dark dark:bg-surface-card">
              <button onClick={() => setFilterMode('mes-ano')}
                className={`px-3 py-2 transition-colors ${filterMode === 'mes-ano' ? 'bg-aviation-600 text-white' : 'text-graphite-600 hover:bg-graphite-100 dark:text-graphite-300 dark:hover:bg-surface-hover'}`}>
                Mês/Ano
              </button>
              <button onClick={() => setFilterMode('periodo')}
                className={`px-3 py-2 transition-colors ${filterMode === 'periodo' ? 'bg-aviation-600 text-white' : 'text-graphite-600 hover:bg-graphite-100 dark:text-graphite-300 dark:hover:bg-surface-hover'}`}>
                Período
              </button>
            </div>
            {filterMode === 'mes-ano' ? (
              <>
                <select value={filtroAno} onChange={e => setFiltroAno(e.target.value)} className={inputClass}>
                  <option value="">Todos</option>
                  {ANOS.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
                <select value={filtroMes} onChange={e => setFiltroMes(e.target.value)} className={inputClass}>
                  <option value="">Todos os meses</option>
                  {MESES.slice(1).map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
                </select>
              </>
            ) : (
              <>
                <input type="date" value={dataInicio} onChange={e => setDataInicio(e.target.value)} className={inputClass} placeholder="Data início" />
                <span className="text-xs text-graphite-400">a</span>
                <input type="date" value={dataFinal} onChange={e => setDataFinal(e.target.value)} className={inputClass} placeholder="Data fim" />
              </>
            )}
            <select value={filtroEquipe} onChange={e => setFiltroEquipe(e.target.value as Equipe)} className={inputClass}>
              <option value="">Todas equipes</option>
              {EQUIPES_SOLICITACAO.map(eq => <option key={eq} value={eq}>{eq}</option>)}
            </select>
            <span className="text-xs text-graphite-400">{filtrados.length} registro(s)</span>
          </div>
          )}

          {filtrados.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-graphite-300/60 bg-white/50 p-12 text-center dark:border-border-dark dark:bg-surface-card">
              <ClipboardList className="mb-4 h-12 w-12 text-graphite-300 dark:text-graphite-600" />
              <h3 className="mb-2 text-lg font-semibold text-graphite-700 dark:text-graphite-300">Nenhuma solicitação encontrada</h3>
              <p className="text-sm text-graphite-400">Clique em "Nova Solicitação" para registrar.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtrados.map(r => (
                <div key={r.id} className="rounded-2xl border border-graphite-200/60 bg-white/80 shadow-sm dark:border-border-dark dark:bg-surface-card">
                  <button onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}
                    className="flex w-full items-center gap-4 px-5 py-4 text-left">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-sm font-bold text-white">
                      <ClipboardList className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-graphite-900 dark:text-graphite-100">
                        {r.itemNome || 'Solicitação'} — Equipe {r.equipe}
                      </p>
                      <p className="text-xs text-graphite-500">
                        {r.dataConferencia ? formatarDataBR(r.dataConferencia) + ' às ' + new Date(r.dataConferencia).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '-'}
                        {r.dataProximaInspecao && <> {' · '}Turno {formatarDataBR(r.dataProximaInspecao)}</>}
                      </p>
                      <p className="mt-1 text-xs text-graphite-500 dark:text-graphite-400">{resumoAuditoria(r, pessoasAuditoria)}</p>
                    </div>
                    {expandedId === r.id ? <ChevronUp className="h-4 w-4 text-graphite-400" /> : <ChevronDown className="h-4 w-4 text-graphite-400" />}
                  </button>
                  {expandedId === r.id && (
                    <div className="border-t border-graphite-200 px-5 py-4 dark:border-border-dark">
                      <p className="whitespace-pre-wrap text-sm text-graphite-700 dark:text-graphite-300">{r.observacoes || 'Sem descrição'}</p>
                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-graphite-500">
                        <span className="rounded-full bg-graphite-100 px-2 py-0.5 dark:bg-surface-hover dark:text-graphite-400">{resumoAuditoria(r, pessoasAuditoria)}</span>
                        {r.dataConferencia && <span className="rounded-full bg-graphite-100 px-2 py-0.5 dark:bg-surface-hover dark:text-graphite-400">{formatarDataHoraBR(r.dataConferencia)}</span>}
                      </div>
                      {podeGerenciar(r) && (
                        <div className="mt-4 flex items-center gap-2">
                          <button onClick={() => iniciarEdicao(r)} className="flex items-center gap-1 rounded-lg bg-graphite-100 px-3 py-1.5 text-xs font-medium text-graphite-700 transition-colors hover:bg-graphite-200 dark:bg-surface-hover dark:text-graphite-300 dark:hover:bg-surface-hover">
                            <Pencil className="h-3.5 w-3.5" /> Editar
                          </button>
                          <button onClick={() => setConfirmDelete(r.id)} className="flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-alert-red transition-colors hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/30">
                            <Trash2 className="h-3.5 w-3.5" /> Excluir
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white/95 p-6 shadow-xl shadow-black/5 backdrop-blur-sm dark:bg-surface-elevated/95 dark:shadow-black/20">
            <h3 className="mb-2 text-lg font-bold text-graphite-900 dark:text-graphite-100">Confirmar exclusão</h3>
            <p className="mb-6 text-sm text-graphite-500 dark:text-graphite-400">Tem certeza que deseja excluir esta solicitação? Esta ação não pode ser desfeita.</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setConfirmDelete(null)} disabled={deleting}
                className="rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-medium text-graphite-700 dark:border-border-dark dark:bg-surface-card/80 dark:text-graphite-200">Cancelar</button>
              <button onClick={() => handleDelete(confirmDelete)} disabled={deleting}
                className="rounded-xl bg-gradient-to-r from-alert-red to-red-700 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-red-500/20 transition-all hover:shadow-xl hover:shadow-red-500/30 active:scale-[0.98] disabled:opacity-50">
                {deleting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
      <PageTour
        steps={SOLICITACOES_TOUR_STEPS}
        targetAttribute="data-solicitacoes-tour"
        title="Abrir tutorial de Solicitações"
        detailLabel="Demanda"
      />
    </PageContainer>
  );
}

export default Solicitacoes;
