import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus, Search, Trash2, Save, X, Timer, Pencil,
  AlertTriangle, Shield, Download, Eye, Printer,
  Ban, Mail, RefreshCw, Signature,
} from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer';
import { PageTitle } from '../../components/layout/PageTitle';
import { SearchSelect } from '../../components/ui/SearchSelect';
import type { AtivoItem } from '../../components/ui/SearchSelect';
import { PdfPreview } from '../../components/documentos/PdfPreview';
import { useContextoOperacional } from '../../hooks/useContextoOperacional';
import { resolverEfetivoOperacional, resolverEquipagemExercicio } from '../../services/efetivoOperacionalService';
import {
  listarTreinos, criarTreino, atualizarTreino,
  excluirTreino, obterProximoNumero,
} from '../../services/tempoRespostaService';
import { listarAtivos } from '../../services/bombeiroService';
import { baixarTempoRespostaPdf, gerarTempoRespostaPdf } from '../../services/tempoRespostaPdfService';
import type { TreinamentoTempoResposta, TreinamentoTempoRespostaInput } from '../../types/tempoResposta';
import { TEMPO_RESPOSTA_PADRAO } from '../../types/tempoResposta';
import { formatarDataBR, hojeLocalISO } from '../../utils/datas';
import { montarOpcoesEfetivoOperacional } from '../../utils/efetivoOperacional';
import { imprimirPdfBlob } from '../../utils/pdfPrint';
import { PageTour } from '../../components/ui/PageTour';
import { usePessoasAuditoria } from '../../hooks/usePessoasAuditoria';
import { resumoAuditoria } from '../../utils/auditoria';
import type { Bombeiro } from '../../types/bombeiro';
import {
  atualizarEnvioAssinatura,
  baixarPdfAssinado,
  cancelarEnvioAssinatura,
  enviarParaAssinatura,
  listarEnviosAssinatura,
  obterPdfAssinado,
  previaEnvioAssinatura,
  reenviarAvisosAssinatura,
  type EnvioAssinatura,
  type PreviaSignatario,
} from '../../services/autentiqueEnviosService';
import { CelulaAssinatura, ConfirmarEnvioModal, SeloAssinatura, bordaAssinatura, funcoesVisiveis, podeBaixarAssinado, situacaoAssinatura } from '../RegistrosDiarios/PTRBAAssinaturas';
import { nomeDocumentoOperacional } from '../../utils/documentFileNames';

/**
 * Tempo Resposta a partir deste dia vai para assinatura pelo Autentique: motoristas e equipagem
 * assinam na tabela das viaturas e o BA-CE e o GS/Embaixador no rodapé. Fica Assinado sozinho quando
 * todos assinarem. Não existe mais o Aprovar manual (igual ao PTR-BA).
 */
const INICIO_ASSINATURA_TEMPO_RESPOSTA = '2026-11-08';
function vaiPelaAssinatura(data: string) {
  return !!data && data.slice(0, 10) >= INICIO_ASSINATURA_TEMPO_RESPOSTA;
}

const EQUIPES = ['Alfa', 'Bravo', 'Charlie', 'Delta'] as const;
const CCI_OPTIONS = ['319', '320', '333'];
const CONCEITO_OPTIONS = ['A', 'R'];
const PERFORMANCE_OPTIONS = ['Satisfatório', 'Insatisfatório'];

const inputCls = 'w-full rounded-xl border border-graphite-300 bg-white px-3 py-2.5 text-sm text-graphite-900 transition-all hover:border-graphite-400 focus:border-aviation-500 focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:hover:border-graphite-500 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated dark:focus:ring-aviation-400/10 dark:scheme-dark';
const labelCls = 'mb-1.5 block text-xs font-semibold uppercase tracking-wider text-graphite-500 dark:text-graphite-400';

const TEMPO_RESPOSTA_TOUR_STEPS = [
  {
    selector: 'main h1',
    title: 'Treinamento de tempo resposta',
    body: 'Esta página registra exercícios de tempo resposta com Fumaça 2, Fumaça 3, viaturas, conceitos, performances e tempos T1/T2/T3.',
    detail: 'O objetivo é documentar acionamento, deslocamento, procedimentos e avaliação do atendimento simulado.',
  },
  {
    selector: 'main button',
    title: 'Novo treino',
    body: 'O botão abre o formulário de tempo resposta.',
    detail: 'Preencha equipe, número/ano, data, hora, local, chefe, viaturas, bombeiros, tempos e avaliação.',
  },
  {
    selector: 'main input, main select',
    title: 'Filtros',
    body: 'Pesquise e filtre por equipe e ano para encontrar exercícios já registrados.',
    detail: 'Use para acompanhar rascunhos, aprovações e documentos de uma equipe específica.',
  },
  {
    selector: 'main .space-y-2, main .space-y-3',
    title: 'Cards dos treinos',
    body: 'Cada card mostra equipe, número, data, status e resumo do treino.',
    detail: 'Ao expandir, aparecem ações para aprovar, visualizar, imprimir, editar ou excluir conforme permissão.',
  },
  {
    selector: 'main [role="combobox"], main textarea',
    title: 'Fumaça 2, Fumaça 3 e avaliação',
    body: 'No formulário, preencha viatura, funções, tempos T1/T2/T3, conceito, performance e textos de avaliação.',
    detail: 'Os campos de coordenação, acionamento, comunicação, deslocamento, tempo resposta e feedbacks formam o conteúdo técnico do documento.',
  },
  {
    selector: 'main iframe, main canvas, main button',
    title: 'PDF e aprovação',
    body: 'Depois de revisar, aprove para fechar o registro e gere a visualização/PDF.',
    detail: 'Antes de aprovar, confira tempos, viaturas, participantes e observações porque isso será usado no documento final.',
  },
];

function fmt(d: string) {
  return formatarDataBR(d);
}

function TextareaField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <textarea value={value} onChange={e => onChange(e.target.value)} rows={3} className={`${inputCls} resize-none`} />
    </div>
  );
}

export default function TempoResposta() {
  const { user, contexto, canManageGlobal, canManageEquipe, equipeEfetiva } = useContextoOperacional();
  const canCreate = canManageGlobal || !!equipeEfetiva;
  const isAdminSistema = contexto.isAdministradorSistema;
  const currentUsername = user?.username || user?.name || '';
  const currentName = user?.name || user?.username || '';
  const [treinos, setTreinos] = useState<TreinamentoTempoResposta[]>([]);
  const [bombeiros, setBombeiros] = useState<Bombeiro[]>([]);
  const pessoasAuditoria = usePessoasAuditoria(bombeiros);
  const [opcoesParticipantes, setOpcoesParticipantes] = useState<AtivoItem[]>([]);
  const [search, setSearch] = useState('');
  const [filtroEquipe, setFiltroEquipe] = useState('');
  const [filtroAno, setFiltroAno] = useState(new Date().getFullYear().toString());
  // Mês do treinamento ('' = todos os meses do ano).
  const [filtroMes, setFiltroMes] = useState(String(new Date().getMonth() + 1).padStart(2, '0'));
  const [formOpen, setFormOpen] = useState(false);
  const [editando, setEditando] = useState<TreinamentoTempoResposta | null>(null);
  const [savingAction, setSavingAction] = useState<'draft' | 'approve' | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [processingPdfId, setProcessingPdfId] = useState<string | null>(null);
  const [expandidoId, setExpandidoId] = useState<string | null>(null);
  const [previewPdfData, setPreviewPdfData] = useState<ArrayBuffer | null>(null);
  const [previewPdfTitle, setPreviewPdfTitle] = useState('');
  const [nomeGsPadrao, setNomeGsPadrao] = useState('');
  const saving = savingAction !== null;
  const equipagemContexto = useRef('');
  const [carregandoEquipagem, setCarregandoEquipagem] = useState(false);
  const [erroEquipagem, setErroEquipagem] = useState('');

  // Form state
  const [formEquipe, setFormEquipe] = useState('');
  const [formNumero, setFormNumero] = useState(0);
  const [numeroManual, setNumeroManual] = useState(false);
  const [carregandoNumero, setCarregandoNumero] = useState(false);
  const [erroNumero, setErroNumero] = useState('');
  const [formAno, setFormAno] = useState('');
  const [formData, setFormData] = useState('');
  const [formHora, setFormHora] = useState('');
  const [formLocal, setFormLocal] = useState('');
  const [formChefeEquipe, setFormChefeEquipe] = useState('');

  // F2
  const [f2Cci, setF2Cci] = useState('');
  const [f2BaMc, setF2BaMc] = useState('');
  const [f2BaCe, setF2BaCe] = useState('');
  const [f2Ba2, setF2Ba2] = useState('');
  const [f2T1, setF2T1] = useState('');
  const [f2T2, setF2T2] = useState('');
  const [f2T3, setF2T3] = useState('');
  const [f2Conceito, setF2Conceito] = useState('');
  const [f2Performance, setF2Performance] = useState('');

  // F3
  const [f3Cci, setF3Cci] = useState('');
  const [f3BaMc, setF3BaMc] = useState('');
  const [f3Ba21, setF3Ba21] = useState('');
  const [f3Ba22, setF3Ba22] = useState('');
  const [f3T1, setF3T1] = useState('');
  const [f3T2, setF3T2] = useState('');
  const [f3T3, setF3T3] = useState('');
  const [f3Conceito, setF3Conceito] = useState('');
  const [f3Performance, setF3Performance] = useState('');

  // Textareas
  const [formObservacoes, setFormObservacoes] = useState('');
  const [formResumo, setFormResumo] = useState('');
  const [formConsideracoes, setFormConsideracoes] = useState('');
  const [formCoordenacao, setFormCoordenacao] = useState('');
  const [formAcionamento, setFormAcionamento] = useState('');
  const [formSistemaAlarmes, setFormSistemaAlarmes] = useState('');
  const [formComunicacao, setFormComunicacao] = useState('');
  const [formDeslocamento, setFormDeslocamento] = useState('');
  const [formVisibilidade, setFormVisibilidade] = useState('');
  const [formProcedimentos, setFormProcedimentos] = useState('');
  const [formTempoResposta, setFormTempoResposta] = useState('');
  const [formFeedbackSpe, setFormFeedbackSpe] = useState('');
  const [formFeedbackTwr, setFormFeedbackTwr] = useState('');
  const [formFeedbackSci, setFormFeedbackSci] = useState('');
  const [formGerente, setFormGerente] = useState('');

  const equipesFormulario = useMemo(() => {
    if (canManageGlobal) return [...EQUIPES];
    return equipeEfetiva ? [equipeEfetiva] : [];
  }, [canManageGlobal, equipeEfetiva]);

  useEffect(() => {
    carregar();
  }, []);

  useEffect(() => { carregar(); }, [filtroAno]);

  useEffect(() => {
    if (!formOpen) return;
    let active = true;
    (async () => {
      try {
        const nomeCompletoGs = await obterNomeGsCompleto();
        if (!active || !nomeCompletoGs) return;
        setNomeGsPadrao(nomeCompletoGs);
        setFormGerente(prev => prev || nomeCompletoGs);
      } catch {
        // Mantém o valor manual caso o cadastro de GS não esteja disponível.
      }
    })();
    return () => { active = false; };
  }, [formOpen]);

  useEffect(() => {
    if (!formOpen || !formAno) return;
    if (editando && formAno === editando.ano) {
      setFormNumero(editando.numero);
      setNumeroManual(true);
      setCarregandoNumero(false);
      setErroNumero('');
      return;
    }
    let active = true;
    setNumeroManual(false);
    setCarregandoNumero(true);
    setErroNumero('');
    obterProximoNumero(formAno)
      .then(numero => { if (active) setFormNumero(numero); })
      .catch(err => { if (active) setErroNumero(err instanceof Error ? err.message : 'Não foi possível consultar a numeração.'); })
      .finally(() => { if (active) setCarregandoNumero(false); });
    return () => { active = false; };
  }, [formOpen, formAno, editando]);

  const [envios, setEnvios] = useState<Record<string, EnvioAssinatura>>({});
  const [envioRegistro, setEnvioRegistro] = useState<TreinamentoTempoResposta | null>(null);
  const [previaEnvio, setPreviaEnvio] = useState<PreviaSignatario[] | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [acaoEnvioId, setAcaoEnvioId] = useState<string | null>(null);

  async function carregarEnvios() {
    try {
      const lista = await listarEnviosAssinatura('temporesposta');
      setEnvios(Object.fromEntries(lista.map(envio => [envio.referenciaId, envio])));
    } catch {
      // Sem o status das assinaturas, a lista continua funcionando.
    }
  }

  // Assinaturas aparecendo sozinhas: com treino aguardando, confere a cada 30 s no nosso servidor.
  const temAguardando = Object.values(envios).some(envio => envio.status === 'aguardando');
  useEffect(() => {
    if (!temAguardando) return;
    const conferir = () => { if (document.visibilityState === 'visible') void carregar(); };
    const intervalo = window.setInterval(conferir, 30_000);
    document.addEventListener('visibilitychange', conferir);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', conferir);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temAguardando, filtroAno]);

  async function carregar() {
    void carregarEnvios();
    const [lista, ativos] = await Promise.all([listarTreinos({ ano: filtroAno }), listarAtivos()]);
    setTreinos(lista);
    setBombeiros(ativos);
  }

  const filtered = useMemo(() => {
    let lista = treinos;
    if (filtroEquipe) lista = lista.filter(t => t.equipe === filtroEquipe);
    if (filtroMes) lista = lista.filter(t => String(t.data || '').slice(5, 7) === filtroMes);
    if (search) {
      const s = search.toLowerCase();
      lista = lista.filter(t =>
        `${String(t.numero).padStart(3, '0')}/${t.ano}`.includes(s) ||
        t.equipe.toLowerCase().includes(s) ||
        t.local.toLowerCase().includes(s)
      );
    }
    return lista;
  }, [treinos, search, filtroEquipe, filtroMes]);

  const stats = useMemo(() => ({
    total: treinos.length,
  }), [treinos]);

  function registroAprovado(registro?: Pick<TreinamentoTempoResposta, 'status'> | null) {
    return registro?.status === 'Aprovado';
  }

  function canUsarPdf(registro: TreinamentoTempoResposta) {
    // Enviado: só depois que toda a equipe assinou (pode faltar o gerente). Antigos (sem envio): se aprovados.
    const envio = envios[registro.id];
    return envio ? podeBaixarAssinado(envio) : registroAprovado(registro);
  }

  function canAlterarRegistro(registro: TreinamentoTempoResposta) {
    // Enviado para assinatura: não muda mais (para corrigir, um administrador cancela o envio).
    if (envios[registro.id]) return false;
    return registroAprovado(registro) ? isAdminSistema : canManageEquipe(registro.equipe);
  }

  function mensagemBloqueioRegistro(registro: TreinamentoTempoResposta) {
    if (envios[registro.id]) return 'Este treino já foi enviado para assinatura e não pode mais ser alterado.';
    return registroAprovado(registro)
      ? 'Este treino já foi assinado. Somente administradores e desenvolvedores podem alterar.'
      : 'Você só pode alterar treinamentos da sua equipe efetiva.';
  }

  async function obterNomeGsCompleto() {
    const listaGs = await listarAtivos({ cargo: 'GS' });
    const gs = listaGs.find(b =>
      `${b.nomeCompleto} ${b.nomeGuerra}`.toLowerCase().includes('gustavo')
    ) || listaGs[0];
    return gs?.nomeCompleto || gs?.nomeGuerra || '';
  }

  async function completarNomesAssinatura(registro: TreinamentoTempoResposta): Promise<TreinamentoTempoResposta> {
    let chefeEquipe = registro.chefeEquipe;
    let gerente = registro.gerente || nomeGsPadrao;

    try {
      const efetivo = await resolverEfetivoOperacional(registro.equipe, registro.data);
      const opcoes = montarOpcoesEfetivoOperacional(efetivo, registro.equipe);
      const nomeSalvo = (registro.chefeEquipe || '').trim().toLowerCase();
      const chefe = opcoes.find(item =>
        item.cargo === 'BA-CE' &&
        (
          item.nomeCompleto.toLowerCase() === nomeSalvo ||
          item.nomeGuerra.toLowerCase() === nomeSalvo
        )
      ) || (!nomeSalvo ? opcoes.find(item => item.cargo === 'BA-CE') : undefined);
      chefeEquipe = chefe?.nomeCompleto || chefeEquipe;
    } catch {
      // Mantém o nome salvo se não conseguir consultar o efetivo.
    }

    if (!gerente) {
      try {
        gerente = await obterNomeGsCompleto();
        if (gerente) setNomeGsPadrao(gerente);
      } catch {
        gerente = registro.aprovadoPorNome || registro.aprovadoPor;
      }
    }

    return {
      ...registro,
      chefeEquipe,
      gerente,
    };
  }

  function limparSelecoesEquipe() {
    equipagemContexto.current = '';
    setF2BaMc('');
    setF2BaCe('');
    setF2Ba2('');
    setF3BaMc('');
    setF3Ba21('');
    setF3Ba22('');
    setFormChefeEquipe('');
  }

  function handleEquipeChange(equipe: string) {
    setFormEquipe(equipe);
    limparSelecoesEquipe();
  }

  function handleDataChange(data: string) {
    setFormData(data);
    if (data) {
      setFormAno(data.slice(0, 4));
    }
    limparSelecoesEquipe();
  }

  function resetForm() {
    equipagemContexto.current = '';
    setErroEquipagem('');
    setNumeroManual(false);
    setErroNumero('');
    setFormEquipe(canManageGlobal ? '' : equipeEfetiva || ''); setFormNumero(0); setFormAno(''); setFormData(''); setFormHora(''); setFormLocal(TEMPO_RESPOSTA_PADRAO.local);
    setF2Cci(''); setF2BaMc(''); setF2BaCe(''); setF2Ba2(''); setF2T1(''); setF2T2(''); setF2T3(''); setF2Conceito(''); setF2Performance('');
    setF3Cci(''); setF3BaMc(''); setF3Ba21(''); setF3Ba22(''); setF3T1(''); setF3T2(''); setF3T3(''); setF3Conceito(''); setF3Performance('');
    setFormObservacoes(TEMPO_RESPOSTA_PADRAO.observacoes); setFormResumo(TEMPO_RESPOSTA_PADRAO.resumoExercicio); setFormConsideracoes(TEMPO_RESPOSTA_PADRAO.consideracoesFinais); setFormCoordenacao(TEMPO_RESPOSTA_PADRAO.coordenacaoTwrSpeSci);
    setFormAcionamento(TEMPO_RESPOSTA_PADRAO.acionamento); setFormSistemaAlarmes(TEMPO_RESPOSTA_PADRAO.sistemaAlarmes); setFormComunicacao(TEMPO_RESPOSTA_PADRAO.comunicacaoFraseologia); setFormDeslocamento(TEMPO_RESPOSTA_PADRAO.deslocamentoVtrs);
    setFormVisibilidade(TEMPO_RESPOSTA_PADRAO.visibilidadeSuperficie); setFormProcedimentos(TEMPO_RESPOSTA_PADRAO.procedimentoPcinc); setFormTempoResposta(TEMPO_RESPOSTA_PADRAO.tempoResposta); setFormFeedbackSpe(TEMPO_RESPOSTA_PADRAO.feedbackSpe); setFormFeedbackTwr(TEMPO_RESPOSTA_PADRAO.feedbackTwr); setFormFeedbackSci(TEMPO_RESPOSTA_PADRAO.feedbackSci);
    setFormGerente(contexto.cargo === 'GS' ? currentName : '');
    setFormChefeEquipe('');
    setOpcoesParticipantes([]);
  }

  async function handleNovo() {
    if (!canCreate) {
      alert('Você precisa ter uma equipe efetiva para criar treinamentos.');
      return;
    }
    resetForm();
    setEditando(null);
    const anoAtual = new Date().getFullYear().toString();
    setFormAno(anoAtual);
    setFormData(hojeLocalISO());
    setFormHora(new Date().toTimeString().slice(0, 5));
    setFormOpen(true);
  }

  useEffect(() => {
    if (!formOpen || !formEquipe || !formData) {
      setOpcoesParticipantes([]);
      setCarregandoEquipagem(false);
      return;
    }
    let active = true;
    setCarregandoEquipagem(true);
    setErroEquipagem('');
    (async () => {
      try {
        const equipagem = await resolverEquipagemExercicio(formEquipe, formData, formHora);
        if (!active) return;
        setOpcoesParticipantes(montarOpcoesEfetivoOperacional(equipagem.efetivo, formEquipe));
        const chave = `${formEquipe}:${formData}`;
        if (equipagemContexto.current !== chave) {
          const { guarnicoes } = equipagem;
          setF2BaMc(prev => prev || guarnicoes.cci02.baMc);
          setF2BaCe(prev => prev || guarnicoes.cci02.baCe);
          setF2Ba2(prev => prev || guarnicoes.cci02.ba2);
          setF3BaMc(prev => prev || guarnicoes.cci03.baMc);
          setF3Ba21(prev => prev || guarnicoes.cci03.ba2_1);
          setF3Ba22(prev => prev || guarnicoes.cci03.ba2_2);
          setFormChefeEquipe(prev => prev || equipagem.chefeEquipe);
          equipagemContexto.current = chave;
        }
      } catch (err) {
        if (active) setErroEquipagem(err instanceof Error ? err.message : 'Não foi possível carregar a equipagem do plantão. Selecione os participantes manualmente.');
      } finally {
        if (active) setCarregandoEquipagem(false);
      }
    })();
    return () => { active = false; };
  }, [formOpen, editando, formEquipe, formData]);

  function handleEditar(t: TreinamentoTempoResposta) {
    if (!canAlterarRegistro(t)) {
      alert(mensagemBloqueioRegistro(t));
      return;
    }
    equipagemContexto.current = `${t.equipe}:${t.data}`;
    setEditando(t);
    setFormEquipe(t.equipe); setFormNumero(t.numero); setFormAno(t.ano);
    setFormData(t.data); setFormHora(t.hora); setFormLocal(t.local);
    setF2Cci(t.f2Cci); setF2BaMc(t.f2BaMc); setF2BaCe(t.f2BaCe); setF2Ba2(t.f2Ba2);
    setF2T1(t.f2T1); setF2T2(t.f2T2); setF2T3(t.f2T3); setF2Conceito(t.f2Conceito); setF2Performance(t.f2Performance);
    setF3Cci(t.f3Cci); setF3BaMc(t.f3BaMc); setF3Ba21(t.f3Ba21); setF3Ba22(t.f3Ba22);
    setF3T1(t.f3T1); setF3T2(t.f3T2); setF3T3(t.f3T3); setF3Conceito(t.f3Conceito); setF3Performance(t.f3Performance);
    setFormObservacoes(t.observacoes); setFormResumo(t.resumoExercicio); setFormConsideracoes(t.consideracoesFinais);
    setFormCoordenacao(t.coordenacaoTwrSpeSci); setFormAcionamento(t.acionamento); setFormSistemaAlarmes(t.sistemaAlarmes);
    setFormComunicacao(t.comunicacaoFraseologia); setFormDeslocamento(t.deslocamentoVtrs); setFormVisibilidade(t.visibilidadeSuperficie);
    setFormProcedimentos(t.procedimentoPcinc); setFormTempoResposta(t.tempoResposta); setFormFeedbackSpe(t.feedbackSpe);
    setFormFeedbackTwr(t.feedbackTwr); setFormFeedbackSci(t.feedbackSci); setFormGerente(t.gerente);
    setFormChefeEquipe(t.chefeEquipe || '');
    setFormOpen(true);
  }

  async function handleSalvar(aprovar = false) {
    const equipeAlvo = canManageGlobal ? formEquipe : equipeEfetiva || '';
    if (!equipeAlvo || !formData || saving || carregandoNumero || carregandoEquipagem) return;
    if (erroNumero) { alert(erroNumero); return; }
    if (!Number.isInteger(formNumero) || formNumero < 1 || formNumero > 2147483647) {
      alert('Informe um número inteiro maior que zero para o documento.');
      return;
    }
    if (editando && !canAlterarRegistro(editando)) {
      alert(mensagemBloqueioRegistro(editando));
      return;
    }
    if (!canManageEquipe(equipeAlvo)) {
      alert('Você só pode salvar treinamentos da sua equipe efetiva.');
      return;
    }
    setSavingAction(aprovar ? 'approve' : 'draft');
    try {
      const ano = formAno || formData.slice(0, 4);
      const data: TreinamentoTempoRespostaInput = {
        equipe: equipeAlvo, numero: formNumero, ano: formAno,
        data: formData, hora: formHora, local: formLocal,
        f2Cci, f2BaMc, f2BaCe, f2Ba2, f2T1, f2T2, f2T3, f2Conceito, f2Performance,
        f3Cci, f3BaMc, f3Ba21, f3Ba22, f3T1, f3T2, f3T3, f3Conceito, f3Performance,
        observacoes: formObservacoes, resumoExercicio: formResumo, consideracoesFinais: formConsideracoes,
        coordenacaoTwrSpeSci: formCoordenacao, acionamento: formAcionamento, sistemaAlarmes: formSistemaAlarmes,
        comunicacaoFraseologia: formComunicacao, deslocamentoVtrs: formDeslocamento,
        visibilidadeSuperficie: formVisibilidade, procedimentoPcinc: formProcedimentos,
        tempoResposta: formTempoResposta, feedbackSpe: formFeedbackSpe,
        feedbackTwr: formFeedbackTwr, feedbackSci: formFeedbackSci,
        chefeEquipe: formChefeEquipe || user?.name || '',
        gerente: formGerente || nomeGsPadrao || (contexto.cargo === 'GS' ? currentName : ''),
        createdBy: editando?.createdBy || currentUsername,
      };
      if (editando) data.updatedBy = currentUsername;
      data.ano = ano;
      data.numero = formNumero;
      if (aprovar) {
        data.status = 'Aprovado';
        data.aprovadoPor = currentUsername;
        data.aprovadoPorNome = currentName;
        data.aprovadoEm = new Date().toISOString();
      }
      if (editando) {
        await atualizarTreino(editando.id, data);
      } else {
        await criarTreino(data, { numeroAutomatico: !numeroManual });
      }
      if (filtroAno !== ano) setFiltroAno(ano);
      setTreinos(await listarTreinos({ ano }));
      setFormOpen(false);
    } catch (err) {
      alert('Erro ao salvar: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally { setSavingAction(null); }
  }

  async function handleExcluir(id: string) {
    const treino = treinos.find(t => t.id === id);
    if (treino && !canAlterarRegistro(treino)) {
      alert(mensagemBloqueioRegistro(treino));
      setDeleteConfirm(null);
      return;
    }
    await excluirTreino(id);
    await carregar();
    setDeleteConfirm(null);
  }

  function closePreviewPdf() {
    setPreviewPdfData(null);
    setPreviewPdfTitle('');
  }

  async function handlePreviewPdf(treino: TreinamentoTempoResposta) {
    setProcessingPdfId(treino.id);
    try {
      closePreviewPdf();
      // Com alguém já assinado mostra o PDF do Autentique (com as assinaturas feitas até agora).
      const envio = envios[treino.id];
      const pdf = envio?.temPdfAssinado
        ? await obterPdfAssinado(envio.id)
        : await gerarTempoRespostaPdf(await completarNomesAssinatura(treino));
      setPreviewPdfData(await pdf.arrayBuffer());
      setPreviewPdfTitle(`${String(treino.numero).padStart(3, '0')}/${treino.ano} - Tempo Resposta`);
    } catch (err) {
      alert('Erro ao visualizar PDF: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally {
      setProcessingPdfId(null);
    }
  }

  async function handlePrintPdf(treino: TreinamentoTempoResposta) {
    if (!canUsarPdf(treino)) {
      alert('Só é possível imprimir depois de aprovado.');
      return;
    }
    setProcessingPdfId(treino.id);
    try {
      const envio = envios[treino.id];
      const pdf = envio
        ? await obterPdfAssinado(envio.id)
        : await gerarTempoRespostaPdf(await completarNomesAssinatura(treino));
      await imprimirPdfBlob(pdf);
    } catch (err) {
      alert('Erro ao imprimir PDF: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally {
      setProcessingPdfId(null);
    }
  }

  async function handleDownloadPdf(treino: TreinamentoTempoResposta) {
    if (!canUsarPdf(treino)) {
      alert('Só é possível baixar depois de aprovado.');
      return;
    }
    setProcessingPdfId(treino.id);
    try {
      const envio = envios[treino.id];
      if (envio) {
        await baixarPdfAssinado(envio.id, nomeDocumentoOperacional(treino.data, 'TEMPO RESPOSTA', treino.equipe), 'primeiraPagina');
      } else {
        await baixarTempoRespostaPdf(await completarNomesAssinatura(treino));
      }
    } catch (err) {
      alert('Erro ao baixar PDF: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally {
      setProcessingPdfId(null);
    }
  }

  /** Equipagem do CRS do plantão (pela escala do dia): recebe o documento como testemunha. */
  async function testemunhasCrs(treino: TreinamentoTempoResposta) {
    try {
      const { guarnicoes } = await resolverEquipagemExercicio(treino.equipe, treino.data, treino.hora);
      return [guarnicoes.crs.baMc, guarnicoes.crs.baLr, guarnicoes.crs.baRe1, guarnicoes.crs.baRe2]
        .map(nome => String(nome || '').trim())
        .filter(Boolean)
        .map(nome => ({ funcao: 'Testemunha', nomeCompleto: nome, situacao: '' }));
    } catch {
      return [];
    }
  }

  async function abrirEnvio(treino: TreinamentoTempoResposta) {
    setErroEnvio(null);
    setPreviaEnvio(null);
    setEnvioRegistro(treino);
    try {
      setPreviaEnvio(await previaEnvioAssinatura({ tipo: 'temporesposta', referenciaId: treino.id, participantes: await testemunhasCrs(treino) }));
    } catch (err) {
      setErroEnvio(err instanceof Error ? err.message : 'Não foi possível buscar quem assina.');
      setPreviaEnvio([]);
    }
  }

  async function confirmarEnvio() {
    const treino = envioRegistro;
    if (!treino) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      // Nome impresso embaixo das linhas = quem vai assinar (ex.: o substituto do gerente nas férias dele).
      const comNomes = await completarNomesAssinatura(treino);
      const gerenteDoDia = previaEnvio?.find(p => p.funcoes.includes('Gerente'))?.nome;
      const chefeDoDia = previaEnvio?.find(p => p.funcoes.includes('Chefe de equipe'))?.nome;
      const pdf = await gerarTempoRespostaPdf({
        ...comNomes,
        ...(gerenteDoDia ? { gerente: gerenteDoDia } : {}),
        ...(chefeDoDia ? { chefeEquipe: chefeDoDia } : {}),
      });
      const nomeArquivo = nomeDocumentoOperacional(treino.data, 'TEMPO RESPOSTA', treino.equipe);
      await enviarParaAssinatura({ tipo: 'temporesposta', referenciaId: treino.id, pdf, nomeArquivo, participantes: await testemunhasCrs(treino) });
      setEnvioRegistro(null);
      await carregar();
    } catch (err) {
      setErroEnvio(err instanceof Error ? err.message : 'Não foi possível enviar para assinatura.');
    } finally {
      setEnviando(false);
    }
  }

  async function atualizarEnvio(envio: EnvioAssinatura) {
    setAcaoEnvioId(envio.id);
    try {
      await atualizarEnvioAssinatura(envio.id);
      await carregar();
    } catch (err) {
      alert('Erro ao atualizar as assinaturas: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally {
      setAcaoEnvioId(null);
    }
  }

  async function reenviarEnvio(envio: EnvioAssinatura) {
    setAcaoEnvioId(envio.id);
    try {
      const { reenviados } = await reenviarAvisosAssinatura(envio.id);
      alert(`Aviso reenviado por e-mail para ${reenviados} pessoa(s) que ainda não assinaram.`);
    } catch (err) {
      alert('Erro ao reenviar os avisos: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    } finally {
      setAcaoEnvioId(null);
    }
  }

  async function cancelarEnvio(envio: EnvioAssinatura) {
    const ok = window.confirm(
      'Tem certeza que deseja cancelar o envio deste Tempo Resposta?\n\n'
      + '- Ninguém mais conseguirá assinar pelos links já enviados.\n'
      + '- As assinaturas já feitas deixam de valer.\n'
      + '- O treino volta a ser rascunho, para corrigir e enviar de novo.',
    );
    if (!ok) return;
    try {
      await cancelarEnvioAssinatura(envio.id);
      await carregar();
    } catch (err) {
      alert('Erro ao cancelar o envio: ' + (err instanceof Error ? err.message : 'Erro desconhecido'));
    }
  }

  function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
    return (
      <div>
        <label className={labelCls}>{label}</label>
        <select value={value} onChange={e => onChange(e.target.value)} className={inputCls}>
          <option value="">Selecione</option>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }

  return (
    <PageContainer>
      <PageTitle icon={Timer} title="Treinamento de Tempo Resposta" />

      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-aviation-200 bg-aviation-50 px-4 py-2 text-center dark:border-aviation-800 dark:bg-aviation-900/20">
              <p className="text-xl font-black text-aviation-700 dark:text-aviation-300">{stats.total}</p>
              <p className="text-[9px] font-bold uppercase tracking-wider text-aviation-500">{filtroAno}</p>
            </div>
          </div>
          {canCreate && (
            <button onClick={handleNovo}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-aviation-500/20 transition-all hover:shadow-xl active:scale-[0.98]">
              <Plus className="h-4 w-4" /> Novo Treino
            </button>
          )}
        </div>

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative max-w-xs flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-graphite-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Pesquisar..." className={`${inputCls} !pl-10`} />
          </div>
          <select value={filtroEquipe} onChange={e => setFiltroEquipe(e.target.value)} className={`${inputCls} !w-auto`}>
            <option value="">Todas equipas</option>
            {EQUIPES.map(eq => <option key={eq} value={eq}>{eq}</option>)}
          </select>
          <select value={filtroMes} onChange={e => setFiltroMes(e.target.value)} className={`${inputCls} !w-auto`} aria-label="Mês">
            <option value="">Todos os meses</option>
            {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>)}
          </select>
          <select value={filtroAno} onChange={e => setFiltroAno(e.target.value)} className={`${inputCls} !w-auto`}>
            {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(a =>
              <option key={a} value={a.toString()}>{a}</option>
            )}
          </select>
        </div>

        {/* Lista */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-graphite-300 bg-white/50 p-12 text-center dark:border-border-dark dark:bg-surface-card/50">
            <Timer className="mb-4 h-12 w-12 text-graphite-300 dark:text-graphite-600" />
            <h3 className="mb-2 text-lg font-semibold text-graphite-700 dark:text-graphite-300">Nenhum treino registado</h3>
            <p className="text-sm text-graphite-400 dark:text-graphite-500">Clique em "Novo Treino" para criar.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(t => {
              const aprovado = registroAprovado(t);
              const podeAlterar = canAlterarRegistro(t);
              const podeUsarPdf = canUsarPdf(t);
              const processing = processingPdfId === t.id;
              const expandido = expandidoId === t.id;
              const envio = envios[t.id];
              const pelaAssinatura = vaiPelaAssinatura(t.data);
              const borda = envio ? bordaAssinatura(situacaoAssinatura(envio)) : null;
              const etiqueta = envio?.status === 'assinado' ? { texto: 'Assinado', cor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' }
                : envio?.status === 'aguardando' ? { texto: 'Aguardando', cor: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' }
                  : envio?.status === 'recusado' ? { texto: 'Recusado', cor: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300' }
                    : aprovado ? { texto: 'Assinado', cor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' }
                      : { texto: 'Rascunho', cor: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' };
              const f2Dados = [
                ['CCI', t.f2Cci],
                ['BA-MC', t.f2BaMc],
                ['BA-CE', t.f2BaCe],
                ['BA-2', t.f2Ba2],
                ['T1', t.f2T1],
                ['T2', t.f2T2],
                ['T3', t.f2T3],
                ['Conceito', t.f2Conceito],
                ['Performance', t.f2Performance],
              ].filter(([, valor]) => Boolean(valor));
              const f3Dados = [
                ['CCI', t.f3Cci],
                ['BA-MC', t.f3BaMc],
                ['BA-2', t.f3Ba21],
                ['BA-2', t.f3Ba22],
                ['T1', t.f3T1],
                ['T2', t.f3T2],
                ['T3', t.f3T3],
                ['Conceito', t.f3Conceito],
                ['Performance', t.f3Performance],
              ].filter(([, valor]) => Boolean(valor));
              return (
                <div key={t.id} className={`rounded-2xl p-4 transition-all hover:shadow-md dark:bg-surface-card ${borda ? `border-2 ${borda} bg-white` : 'border border-graphite-200/60 bg-white/80 dark:border-border-dark'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandidoId(expandido ? null : t.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-aviation-500 to-aviation-700 text-sm font-bold text-white">
                        {t.equipe.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold text-graphite-900 dark:text-graphite-100">
                            {String(t.numero).padStart(3, '0')}/{t.ano} - {t.equipe} - Tempo Resposta
                          </p>
                        </div>
                        <p className="truncate text-xs text-graphite-500 dark:text-graphite-400">
                          {fmt(t.data)} {t.hora && `às ${t.hora}`} - {t.local || 'Sem local'} - Chefe: {t.chefeEquipe || '-'}
                        </p>
                        <p className="truncate text-xs text-graphite-500 dark:text-graphite-400">{resumoAuditoria(t, pessoasAuditoria)}</p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-2 self-center">
                      {envio && <SeloAssinatura envio={envio} />}
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${etiqueta.cor}`}>
                        {etiqueta.texto}
                      </span>
                    </div>
                  </div>

                  {expandido && (
                    <div className="mt-4 space-y-4 border-t border-graphite-200/60 pt-4 dark:border-border-dark">
                      <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-4">
                        <div><span className="font-black text-graphite-500 dark:text-graphite-400">Data</span><p className="font-semibold text-graphite-900 dark:text-graphite-100">{fmt(t.data)}</p></div>
                        <div><span className="font-black text-graphite-500 dark:text-graphite-400">Hora</span><p className="font-semibold text-graphite-900 dark:text-graphite-100">{t.hora || '-'}</p></div>
                        <div><span className="font-black text-graphite-500 dark:text-graphite-400">Local</span><p className="font-semibold text-graphite-900 dark:text-graphite-100">{t.local || '-'}</p></div>
                        <div><span className="font-black text-graphite-500 dark:text-graphite-400">Chefe</span><p className="font-semibold text-graphite-900 dark:text-graphite-100">{t.chefeEquipe || '-'}</p></div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-xl border border-graphite-200/60 bg-graphite-50/70 p-3 dark:border-border-dark dark:bg-surface-hover/60">
                          <p className="mb-2 text-xs font-black uppercase tracking-wider text-aviation-700 dark:text-aviation-300">Faísca 2</p>
                          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                            {f2Dados.length === 0 ? (
                              <p className="text-graphite-500 dark:text-graphite-400">Sem dados preenchidos.</p>
                            ) : (
                              f2Dados.map(([label, valor], index) => (
                                <p key={`${label}-${index}`} className="min-w-0 text-graphite-700 dark:text-graphite-300">
                                  <b>{label}:</b> <span className="break-words">{valor}</span>
                                </p>
                              ))
                            )}
                          </div>
                        </div>
                        <div className="rounded-xl border border-graphite-200/60 bg-graphite-50/70 p-3 dark:border-border-dark dark:bg-surface-hover/60">
                          <p className="mb-2 text-xs font-black uppercase tracking-wider text-aviation-700 dark:text-aviation-300">Faísca 3</p>
                          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                            {f3Dados.length === 0 ? (
                              <p className="text-graphite-500 dark:text-graphite-400">Sem dados preenchidos.</p>
                            ) : (
                              f3Dados.map(([label, valor], index) => (
                                <p key={`${label}-${index}`} className="min-w-0 text-graphite-700 dark:text-graphite-300">
                                  <b>{label}:</b> <span className="break-words">{valor}</span>
                                </p>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      {(t.resumoExercicio || t.observacoes || t.consideracoesFinais) && (
                        <div className="space-y-2 text-xs text-graphite-700 dark:text-graphite-300">
                          {t.resumoExercicio && <p><b>Resumo:</b> {t.resumoExercicio}</p>}
                          {t.observacoes && <p><b>Observações:</b> {t.observacoes}</p>}
                          {t.consideracoesFinais && <p><b>Considerações:</b> {t.consideracoesFinais}</p>}
                        </div>
                      )}

                      {envio && (
                        <div className="rounded-xl border border-graphite-200/60 bg-white p-3 dark:border-border-dark dark:bg-surface-card">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-graphite-400 dark:text-graphite-500">Assinaturas</span>
                          <div className="mt-1 divide-y divide-graphite-100 dark:divide-border-dark">
                            {envio.signatarios.map(signatario => (
                              <div key={signatario.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                                <span className="text-graphite-800 dark:text-graphite-100">
                                  <span className="font-semibold">{funcoesVisiveis(signatario.funcoes)}</span> · {signatario.nome}
                                </span>
                                <CelulaAssinatura envioId={envio.id} signatario={signatario} documento="Tempo Resposta" />
                              </div>
                            ))}
                          </div>
                          <p className="mt-1 text-xs text-graphite-500 dark:text-graphite-400">
                            Enviado por {envio.enviadoPorNome || '-'} em {new Date(envio.enviadoEm).toLocaleString('pt-BR')}. Fica assinado quando todos assinarem; quem está como Testemunha (equipagem do CRS) não segura o documento.
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 border-t border-graphite-200/60 pt-3 dark:border-border-dark">
                        <button type="button" onClick={() => void handlePreviewPdf(t)} disabled={processing} className="flex items-center gap-2 rounded-xl border border-aviation-300 bg-white px-4 py-2.5 text-sm font-semibold text-aviation-700 transition-all hover:bg-aviation-50 disabled:opacity-60 dark:border-aviation-700 dark:bg-aviation-900/20 dark:text-aviation-300" title="Ver documento">
                          <Eye className="h-4 w-4" /> {processing ? 'Abrindo documento' : 'Ver documento'}
                        </button>
                        {podeUsarPdf && (
                          <button type="button" onClick={() => void handleDownloadPdf(t)} disabled={processing} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-aviation-500/20 transition-all hover:from-aviation-500 hover:to-aviation-600 disabled:opacity-60" title="Baixar PDF">
                            <Download className="h-4 w-4" /> {envio ? 'Download PDF assinado' : 'Download PDF'}
                          </button>
                        )}
                        {podeUsarPdf && (
                          <button type="button" onClick={() => void handlePrintPdf(t)} disabled={processing} className="flex items-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-semibold text-graphite-700 transition-all hover:bg-graphite-50 disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200" title="Imprimir">
                            <Printer className="h-4 w-4" /> Imprimir
                          </button>
                        )}
                        {podeAlterar && (
                          <>
                            <button type="button" onClick={() => handleEditar(t)} className="flex items-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-semibold text-graphite-700 transition-all hover:bg-graphite-50 disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200" title="Editar">
                              <Pencil className="h-4 w-4" /> Editar
                            </button>
                            <button type="button" onClick={() => setDeleteConfirm(t.id)} className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-alert-red transition-all hover:bg-red-500/15" title="Excluir">
                              <Trash2 className="h-4 w-4" /> Excluir
                            </button>
                          </>
                        )}
                        {!envio && !aprovado && pelaAssinatura && podeAlterar && (
                          <button type="button" onClick={() => void abrirEnvio(t)} className="flex items-center gap-2 rounded-xl border border-aviation-500/40 bg-aviation-500/10 px-4 py-2.5 text-sm font-semibold text-aviation-700 transition-all hover:bg-aviation-500/15 dark:text-aviation-300">
                            <Signature className="h-4 w-4" /> Enviar para assinatura
                          </button>
                        )}
                        {envio?.status === 'aguardando' && (
                          <button type="button" onClick={() => void atualizarEnvio(envio)} disabled={acaoEnvioId === envio.id} title="Consulta agora no Autentique quem já assinou" className="flex items-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-semibold text-graphite-700 transition-all hover:bg-graphite-50 disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200">
                            <RefreshCw className={`h-4 w-4 ${acaoEnvioId === envio.id ? 'animate-spin' : ''}`} /> {acaoEnvioId === envio.id ? 'Atualizando...' : 'Atualizar assinaturas'}
                          </button>
                        )}
                        {envio?.status === 'aguardando' && envio.podeGerir && (
                          <button type="button" onClick={() => void reenviarEnvio(envio)} disabled={acaoEnvioId === envio.id} className="flex items-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-semibold text-graphite-700 transition-all hover:bg-graphite-50 disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200">
                            <Mail className="h-4 w-4" /> Reenviar aviso por e-mail
                          </button>
                        )}
                        {envio && isAdminSistema && (
                          <button type="button" onClick={() => void cancelarEnvio(envio)} className="ml-auto flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-semibold text-alert-red transition-all hover:bg-red-500/15">
                            <Ban className="h-4 w-4" /> Cancelar envio
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 py-5">
          <div className="relative w-full max-w-4xl mx-4 rounded-2xl bg-white/95 p-6 shadow-2xl backdrop-blur-sm dark:bg-surface-elevated/95">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold text-graphite-900 dark:text-graphite-100">
                  {editando ? 'Editar' : 'Novo'} Treino de Tempo Resposta
                </h2>
                {editando && (
                  <p className="mt-1 text-xs font-semibold text-graphite-500 dark:text-graphite-400">
                    Status: {registroAprovado(editando) ? 'Assinado' : 'Rascunho'}
                  </p>
                )}
              </div>
              <button onClick={() => setFormOpen(false)}
                className="rounded-xl p-1.5 text-graphite-400 hover:bg-graphite-100 dark:hover:bg-surface-hover">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              {!editando && <p className="text-sm text-graphite-500 dark:text-graphite-400">Textos preenchidos com o modelo de referência. A equipagem é carregada pela equipe/data do plantão e pode ser alterada por quem estiver criando o documento.</p>}
              {/* Cabeçalho */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div>
                  <label className={labelCls}>Equipe</label>
                  <select value={formEquipe} onChange={e => handleEquipeChange(e.target.value)} disabled={!canManageGlobal} className={inputCls}>
                    <option value="">Selecione</option>
                    {equipesFormulario.map(eq => <option key={eq} value={eq}>{eq}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Nº do Treino</label>
                  <div className="flex items-center gap-2">
                    <input type="number" min={1} max={2147483647} step={1} aria-label="Número do documento" value={formNumero || ''}
                      disabled={carregandoNumero || saving}
                      onChange={e => { setFormNumero(Number(e.target.value)); setNumeroManual(true); }} className={inputCls} />
                    <span className="shrink-0 text-sm text-graphite-500 dark:text-graphite-400">/{formAno}</span>
                  </div>
                  <p className="mt-1 text-xs text-graphite-500 dark:text-graphite-400">
                    {carregandoNumero ? 'Consultando sequência...' : erroNumero || (numeroManual ? 'Número definido manualmente.' : 'Sequência automática por ano. Pode alterar o número.')}
                  </p>
                </div>
                <div>
                  <label className={labelCls}>Data</label>
                  <input type="date" value={formData} onChange={e => handleDataChange(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Hora</label>
                  <input type="time" value={formHora} onChange={e => setFormHora(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Local</label>
                <input type="text" value={formLocal} onChange={e => setFormLocal(e.target.value)} placeholder="Local..." className={inputCls} />
              </div>

              <p className="text-sm text-graphite-500 dark:text-graphite-400" role="status">{carregandoEquipagem ? 'Carregando equipagem do plantão...' : erroEquipagem}</p>
              {/* F2 */}
              <div className="rounded-xl border-2 border-amber-200 bg-amber-50/30 p-4 dark:border-amber-800 dark:bg-amber-900/10">
                <h4 className="text-sm font-bold text-amber-700 dark:text-amber-300 mb-3 flex items-center gap-2">
                  <Shield className="h-4 w-4" /> FAISCA 2
                </h4>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-3">
                    <SelectField label="CCI" value={f2Cci} onChange={setF2Cci}
                      options={CCI_OPTIONS.map(v => ({ value: v, label: `CCI ${v}` }))} />
                    <SlotField label="BA-MC" value={f2BaMc} onChange={setF2BaMc} cargo="BA-MC" options={opcoesParticipantes} />
                    <SlotField label="BA-CE" value={f2BaCe} onChange={setF2BaCe} cargo="BA-CE" options={opcoesParticipantes} />
                    <SlotField label="BA-2" value={f2Ba2} onChange={setF2Ba2} cargo="BA-2" options={opcoesParticipantes} />
                  </div>
                  <div className="space-y-3">
                    <SelectField label="Conceito" value={f2Conceito} onChange={setF2Conceito}
                      options={CONCEITO_OPTIONS.map(v => ({ value: v, label: v === 'A' ? 'Aprovado' : 'Reprovado' }))} />
                    <SelectField label="Performance" value={f2Performance} onChange={setF2Performance}
                      options={PERFORMANCE_OPTIONS.map(v => ({ value: v, label: v }))} />
                    <div>
                      <label className={labelCls}>T1 (HH:MM:SS)</label>
                      <input type="text" value={f2T1} onChange={e => setF2T1(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>T2 (HH:MM:SS)</label>
                      <input type="text" value={f2T2} onChange={e => setF2T2(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>T3 (HH:MM:SS)</label>
                      <input type="text" value={f2T3} onChange={e => setF2T3(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                  </div>
                </div>
              </div>

              {/* F3 */}
              <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/30 p-4 dark:border-emerald-800 dark:bg-emerald-900/10">
                <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mb-3 flex items-center gap-2">
                  <Shield className="h-4 w-4" /> FAISCA 3
                </h4>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-3">
                    <SelectField label="CCI" value={f3Cci} onChange={setF3Cci}
                      options={CCI_OPTIONS.map(v => ({ value: v, label: `CCI ${v}` }))} />
                    <SlotField label="BA-MC" value={f3BaMc} onChange={setF3BaMc} cargo="BA-MC" options={opcoesParticipantes} />
                    <SlotField label="BA-2" value={f3Ba21} onChange={setF3Ba21} cargo="BA-2" options={opcoesParticipantes} />
                    <SlotField label="BA-2" value={f3Ba22} onChange={setF3Ba22} cargo="BA-2" options={opcoesParticipantes} />
                  </div>
                  <div className="space-y-3">
                    <SelectField label="Conceito" value={f3Conceito} onChange={setF3Conceito}
                      options={CONCEITO_OPTIONS.map(v => ({ value: v, label: v === 'A' ? 'Aprovado' : 'Reprovado' }))} />
                    <SelectField label="Performance" value={f3Performance} onChange={setF3Performance}
                      options={PERFORMANCE_OPTIONS.map(v => ({ value: v, label: v }))} />
                    <div>
                      <label className={labelCls}>T1 (HH:MM:SS)</label>
                      <input type="text" value={f3T1} onChange={e => setF3T1(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>T2 (HH:MM:SS)</label>
                      <input type="text" value={f3T2} onChange={e => setF3T2(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>T3 (HH:MM:SS)</label>
                      <input type="text" value={f3T3} onChange={e => setF3T3(e.target.value)} placeholder="00:00:00" className={inputCls} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Textareas */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <TextareaField label="Observações" value={formObservacoes} onChange={setFormObservacoes} />
                <TextareaField label="Resumo do Exercício" value={formResumo} onChange={setFormResumo} />
                <TextareaField label="Considerações Finais" value={formConsideracoes} onChange={setFormConsideracoes} />
                <TextareaField label="Coordenação TWR/SPE/SCI" value={formCoordenacao} onChange={setFormCoordenacao} />
                <TextareaField label="Acionamento" value={formAcionamento} onChange={setFormAcionamento} />
                <TextareaField label="Sistema de Alarmes" value={formSistemaAlarmes} onChange={setFormSistemaAlarmes} />
                <TextareaField label="Comunicação / Fraseologia" value={formComunicacao} onChange={setFormComunicacao} />
                <TextareaField label="Deslocamento VTR's" value={formDeslocamento} onChange={setFormDeslocamento} />
                <TextareaField label="Visibilidade e Superfície" value={formVisibilidade} onChange={setFormVisibilidade} />
                <TextareaField label="Procedimento PCINC" value={formProcedimentos} onChange={setFormProcedimentos} />
                <TextareaField label="Tempo Resposta" value={formTempoResposta} onChange={setFormTempoResposta} />
                <TextareaField label="Feedback SPE" value={formFeedbackSpe} onChange={setFormFeedbackSpe} />
                <TextareaField label="Feedback TWR" value={formFeedbackTwr} onChange={setFormFeedbackTwr} />
                <TextareaField label="Feedback SCI" value={formFeedbackSci} onChange={setFormFeedbackSci} />
              </div>

              {/* Chefe + Gerente */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-graphite-200/60 bg-graphite-50/80 p-4 dark:border-border-dark dark:bg-surface-card/80">
                  <label className={labelCls}>Chefe de Equipe</label>
                  <SearchSelect value={formChefeEquipe} onChange={setFormChefeEquipe} valueField="nomeCompleto" cargo="BA-CE"
                    options={opcoesParticipantes} placeholder={formChefeEquipe || 'Selecione o chefe de equipe'} />
                </div>
                <div>
                  <label className={labelCls}>GS / Embaixador (Gerente)</label>
                  <input type="text" value={formGerente} onChange={e => setFormGerente(e.target.value)}
                    placeholder="Nome do gerente..." className={inputCls} />
                </div>
              </div>

              {/* Botões */}
              <div className="flex justify-end gap-3 border-t border-graphite-200 pt-4 dark:border-border-dark">
                <button onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-graphite-300 bg-white px-4 py-2.5 text-sm font-medium text-graphite-700 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200">
                  Cancelar
                </button>
                <button onClick={() => handleSalvar(false)} disabled={!formEquipe || !formData || saving || carregandoNumero || carregandoEquipagem || !!erroNumero}
                  className="flex items-center gap-2 rounded-xl border border-aviation-300 bg-white px-5 py-2.5 text-sm font-semibold text-aviation-700 transition-all hover:bg-aviation-50 disabled:opacity-50 dark:border-aviation-700 dark:bg-aviation-900/20 dark:text-aviation-300">
                  <Save className="h-4 w-4" /> {savingAction === 'draft' ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {envioRegistro && (
        <ConfirmarEnvioModal
          titulo={`Tempo Resposta ${String(envioRegistro.numero).padStart(3, '0')}/${envioRegistro.ano} - Equipe ${envioRegistro.equipe} - ${fmt(envioRegistro.data)}`}
          documento="Tempo Resposta"
          assinantes={previaEnvio}
          enviando={enviando}
          erro={erroEnvio}
          onCancelar={() => { if (!enviando) setEnvioRegistro(null); }}
          onConfirmar={() => void confirmarEnvio()}
        />
      )}

      {previewPdfData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl shadow-black/10 dark:bg-surface-elevated">
            <div className="flex items-center justify-between gap-3 border-b border-graphite-200/70 px-5 py-4 dark:border-border-dark">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-graphite-900 dark:text-graphite-100">{previewPdfTitle || 'Tempo Resposta'}</h3>
                <p className="text-xs text-graphite-500 dark:text-graphite-400">Visualização do documento</p>
              </div>
              <button onClick={closePreviewPdf} className="shrink-0 rounded-lg p-1.5 text-graphite-500 transition-colors hover:bg-graphite-100 hover:text-graphite-800 dark:text-graphite-300 dark:hover:bg-surface-hover" title="Fechar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-graphite-100/60 p-4 dark:bg-surface-card/40">
              <PdfPreview pdfData={previewPdfData} fields={[]} />
            </div>
          </div>
        </div>
      )}

      {/* Delete */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl dark:bg-surface-elevated">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/20">
                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <h3 className="text-lg font-bold text-graphite-900 dark:text-graphite-100">Confirmar exclusão</h3>
            </div>
            <p className="mb-6 text-sm text-graphite-500 dark:text-graphite-400">Tem certeza que deseja excluir este treino?</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteConfirm(null)}
                className="rounded-xl border border-graphite-300 bg-white px-4 py-2.5 text-sm font-medium text-graphite-700 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200">Cancelar</button>
              <button onClick={() => handleExcluir(deleteConfirm)}
                className="rounded-xl bg-gradient-to-r from-red-600 to-red-700 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-red-500/20 transition-all hover:shadow-xl active:scale-[0.98]">Excluir</button>
            </div>
          </div>
        </div>
      )}
      <PageTour
        steps={TEMPO_RESPOSTA_TOUR_STEPS}
        targetAttribute="data-tempo-resposta-tour"
        title="Abrir tutorial de Tempo Resposta"
        detailLabel="Cronometragem"
      />
    </PageContainer>
  );
}

function SlotField({ label, value, onChange, cargo, options }: { label: string; value: string; onChange: (v: string) => void; cargo?: string; options: AtivoItem[] }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-graphite-500 dark:text-graphite-400">{label}</label>
      <SearchSelect
        value={value}
        onChange={onChange}
        cargo={cargo}
        options={options}
        showCargo
        displayMode="operational"
        placeholder={value || `Selecione ${label}`}
      />
    </div>
  );
}
