import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, ChevronDown, Download, Eye, FileCheck, Mail, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer';
import { PageTitle } from '../../components/layout/PageTitle';
import {
  atualizarEnvioAssinatura,
  baixarPdfAssinado,
  cancelarEnvioAssinatura,
  listarEnviosAssinatura,
  obterPdfAssinado,
  reenviarAvisosAssinatura,
  type EnvioAssinatura,
  type SignatarioEnvio,
} from '../../services/autentiqueEnviosService';
import { excluirDds, listarDds } from '../../services/ddsService';
import { formatarDataBR, hojeLocalISO } from '../../utils/datas';
import { SITUACOES_DDS, type DdsSalvo } from '../../utils/ddsLista';
import { bordaAssinatura, CelulaAssinatura, SeloAssinatura, situacaoAssinatura } from '../RegistrosDiarios/PTRBAAssinaturas';
import { NovoDDS } from './NovoDDS';

const INTERVALO_ASSINATURAS = 30_000;
const botao = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2 text-sm font-semibold text-graphite-700 transition-colors hover:bg-graphite-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200 dark:hover:bg-surface-hover';
const botaoPrincipal = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-aviation-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-aviation-700';
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
// O mesmo filtro do PTR-BA e do LRO.
const inputClass = 'rounded-xl border border-graphite-300/60 bg-white/70 px-3 py-2.5 text-sm backdrop-blur-sm transition-all duration-200 hover:border-graphite-300/70 focus:border-aviation-500/50 focus:bg-white focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated';
const textoFraco = 'text-graphite-600 dark:text-graphite-400';
const textoForte = 'text-graphite-900 dark:text-graphite-100';

const mensagem = (err: unknown, padrao: string) => (err instanceof Error ? err.message : padrao);

function ListaAssinantes({ titulo, pessoas, envio, vazio }: { titulo: string; pessoas: SignatarioEnvio[]; envio: EnvioAssinatura; vazio: string }) {
  return (
    <section>
      <h3 className={`text-sm font-semibold ${textoForte}`}>{titulo} ({pessoas.length})</h3>
      {pessoas.length ? (
        <ul className="mt-1 divide-y divide-graphite-200/60 dark:divide-border-dark">
          {pessoas.map(s => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className={textoForte}><span className="font-semibold">{s.funcoes.join(' / ')}</span> · {s.nome}</span>
              <CelulaAssinatura envioId={envio.id} signatario={s} documento="DDS" />
            </li>
          ))}
        </ul>
      ) : <p className={`mt-1 text-sm ${textoFraco}`}>{vazio}</p>}
    </section>
  );
}

export default function DDS() {
  const [criando, setCriando] = useState(false);
  const [ano, setAno] = useState(() => Number(hojeLocalISO().slice(0, 4)));
  const [mes, setMes] = useState(() => Number(hojeLocalISO().slice(5, 7)));
  const [lista, setLista] = useState<DdsSalvo[] | null>(null);
  const [envios, setEnvios] = useState<Record<string, EnvioAssinatura>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const pedido = useRef(0);

  const anoAtual = Number(hojeLocalISO().slice(0, 4));
  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - i);
  // Em dezembro dá para mandar o DDS de janeiro: o ano dele entra na lista.
  if (ano > anoAtual) anos.unshift(ano);

  const carregar = useCallback(async () => {
    const atual = ++pedido.current;
    try {
      const doMes = await listarDds({ ano, mes });
      const enviados = doMes.length ? await listarEnviosAssinatura('dds', doMes.map(d => d.id)) : [];
      // Quem trocou de mês enquanto carregava não pode ver o resultado do mês antigo.
      if (atual !== pedido.current) return;
      setLista(doMes);
      setEnvios(Object.fromEntries(enviados.map(e => [e.referenciaId, e])));
      setErro('');
    } catch (err) {
      if (atual === pedido.current) setErro(mensagem(err, 'Não foi possível buscar os DDS.'));
    }
  }, [ano, mes]);

  useEffect(() => {
    if (criando) return;
    setLista(null);
    void carregar();
  }, [carregar, criando]);

  const temAguardando = Object.values(envios).some(e => e.status === 'aguardando');
  useEffect(() => {
    if (!temAguardando || criando) return;
    const id = setInterval(() => { if (!document.hidden) void carregar(); }, INTERVALO_ASSINATURAS);
    return () => clearInterval(id);
  }, [temAguardando, criando, carregar]);

  async function agir(envio: EnvioAssinatura, acao: () => Promise<string | void>) {
    setOcupado(envio.id);
    setErro('');
    setAviso('');
    try {
      const resultado = await acao();
      if (resultado) setAviso(resultado);
    } catch (err) {
      setErro(mensagem(err, 'Não foi possível concluir. Tente de novo.'));
    } finally {
      setOcupado(null);
    }
  }

  // A janela abre já no clique (senão o navegador bloqueia) e recebe o PDF quando ele chega.
  function ver(envio: EnvioAssinatura) {
    const janela = window.open('', '_blank');
    void agir(envio, async () => {
      try {
        const url = URL.createObjectURL(await obterPdfAssinado(envio.id));
        if (janela) janela.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        janela?.close();
        throw err;
      }
    });
  }

  function cancelar(envio: EnvioAssinatura) {
    if (!window.confirm('Cancelar o envio deste DDS?\n\nNinguém mais conseguirá assinar pelos links já enviados, e as assinaturas já feitas deixam de valer.')) return;
    void agir(envio, async () => { await cancelarEnvioAssinatura(envio.id); await carregar(); });
  }

  function excluir(d: DdsSalvo) {
    if (!window.confirm(`Excluir este DDS que não foi enviado?\n\n${d.assunto}`)) return;
    setErro('');
    setAviso('');
    setOcupado(d.id);
    excluirDds(d.id).then(carregar)
      .catch(err => setErro(mensagem(err, 'Não foi possível excluir o DDS.')))
      .finally(() => setOcupado(null));
  }

  if (criando) {
    return (
      <PageContainer>
        <PageTitle icon={FileCheck} title="Novo DDS" subtitle="Coloque a folha da empresa, confira as pessoas e mande para assinatura." />
        <NovoDDS onVoltar={() => setCriando(false)}
          onEnviado={(enviado, quantas) => {
            setAno(Number(enviado.slice(0, 4)));
            setMes(Number(enviado.slice(5, 7)));
            setCriando(false);
            setErro('');
            setAviso(`DDS enviado para ${quantas} ${quantas === 1 ? 'pessoa' : 'pessoas'}. Cada uma recebe o link por e-mail.`);
          }} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageTitle icon={FileCheck} title="DDS" subtitle="Diálogos de segurança, com quem assinou e quem falta." />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Filtrar por ano" value={ano || ''} onChange={e => { setAberto(null); setAno(Number(e.target.value)); }} className={inputClass}>
            <option value="">Todos os anos</option>
            {anos.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <select aria-label="Filtrar por mês" value={mes || ''} onChange={e => { setAberto(null); setMes(Number(e.target.value)); }} className={inputClass}>
            <option value="">Todos os meses</option>
            {MESES.map((nome, i) => <option key={nome} value={i + 1}>{nome}</option>)}
          </select>
          {lista && <p className="text-sm text-graphite-500 dark:text-graphite-400" aria-live="polite">{lista.length} DDS</p>}
        </div>
        <button type="button" className={botaoPrincipal} onClick={() => setCriando(true)}><Plus className="h-4 w-4" /> Novo DDS</button>
      </div>

      {erro && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">{erro}</div>}
      {aviso && <div role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">{aviso}</div>}

      {!lista ? !erro && <p role="status" className={`text-sm ${textoFraco}`}>Buscando os DDS...</p> : !lista.length ? (
        <p className={`rounded-2xl border border-dashed border-graphite-300 px-6 py-12 text-center text-sm dark:border-border-dark ${textoFraco}`}>
          {ano && mes ? 'Nenhum DDS neste mês.' : 'Nenhum DDS neste período.'} Clique em “Novo DDS” para colocar a folha da empresa.
        </p>
      ) : (
        <ul className="space-y-3">
          {lista.map(d => {
            const envio = envios[d.id];
            const expandido = aberto === d.id;
            const foraDoDia = d.pessoas.filter(p => p.situacao !== 'assina');
            const pendentes = envio?.signatarios.filter(s => s.status !== 'assinado') ?? [];
            const assinados = envio?.signatarios.filter(s => s.status === 'assinado') ?? [];
            const borda = envio && bordaAssinatura(situacaoAssinatura(envio));
            return (
              <li key={d.id} className={`rounded-2xl bg-white dark:bg-surface-card ${borda ? `border-2 ${borda}` : 'border border-graphite-200/60 dark:border-border-dark'}`}>
                <button type="button" aria-expanded={expandido} onClick={() => setAberto(expandido ? null : d.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-left">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className={`block break-words text-sm font-bold ${textoForte}`}>{d.assunto}</span>
                    <span className={`mt-0.5 block text-xs ${textoFraco}`}>
                      {(!ano || !mes) && `${MESES[d.mes - 1]} de ${d.ano} · `}
                      {envio ? `Enviado em ${formatarDataBR(envio.enviadoEm)} por ${envio.enviadoPorNome || '-'}` : `Criado em ${formatarDataBR(d.createdAt)}, ainda não enviado`}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <SeloAssinatura envio={envio} />
                    <ChevronDown className={`h-4 w-4 text-graphite-500 transition-transform motion-reduce:transition-none ${expandido ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </span>
                </button>

                {expandido && (
                  <div className="space-y-5 border-t border-graphite-200/60 p-4 dark:border-border-dark">
                    {envio && (
                      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
                        <ListaAssinantes titulo="Falta assinar" pessoas={pendentes} envio={envio} vazio="Ninguém. Todos já assinaram." />
                        <ListaAssinantes titulo="Já assinou" pessoas={assinados} envio={envio} vazio="Ninguém assinou ainda." />
                      </div>
                    )}
                    {foraDoDia.length > 0 && (
                      <section>
                        <h3 className={`text-sm font-semibold ${textoForte}`}>Não assina ({foraDoDia.length})</h3>
                        <ul className="mt-1 grid gap-x-8 lg:grid-cols-2">
                          {foraDoDia.map(p => (
                            <li key={p.id} className={`flex justify-between gap-3 py-1.5 text-sm ${textoForte}`}>
                              <span><span className="font-semibold">{p.cargo}</span> · {p.nome}</span>
                              <span className={textoFraco}>{SITUACOES_DDS.find(s => s.value === p.situacao)?.label}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                    {!envio && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-graphite-200/60 pt-4 dark:border-border-dark">
                        <p className={`text-sm ${textoFraco}`}>Para mandar, clique em “Novo DDS”: a lista já vem conferida deste aqui.</p>
                        <button type="button" className={botao} disabled={ocupado === d.id} onClick={() => excluir(d)}><Trash2 className="h-4 w-4" /> Excluir</button>
                      </div>
                    )}
                    {envio && (
                      <div className="flex flex-wrap gap-2 border-t border-graphite-200/60 pt-4 dark:border-border-dark">
                        {envio.temPdfAssinado && (
                          <button type="button" className={botao} disabled={ocupado === envio.id} onClick={() => ver(envio)}><Eye className="h-4 w-4" /> Ver documento</button>
                        )}
                        {envio.status === 'assinado' && envio.temPdfAssinado && (
                          <button type="button" className={botao} disabled={ocupado === envio.id}
                            onClick={() => void agir(envio, () => baixarPdfAssinado(envio.id, `DDS - ${d.assunto.split('|')[0].replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf`, 'semAuditoria'))}>
                            <Download className="h-4 w-4" /> Baixar PDF assinado
                          </button>
                        )}
                        {envio.status === 'aguardando' && (
                          <button type="button" className={botao} disabled={ocupado === envio.id}
                            onClick={() => void agir(envio, async () => { await atualizarEnvioAssinatura(envio.id); await carregar(); })}>
                            <RefreshCw className={`h-4 w-4 ${ocupado === envio.id ? 'animate-spin motion-reduce:animate-none' : ''}`} /> Atualizar assinaturas
                          </button>
                        )}
                        {envio.status === 'aguardando' && envio.podeGerir && (
                          <button type="button" className={botao} disabled={ocupado === envio.id}
                            onClick={() => void agir(envio, async () => `Aviso reenviado por e-mail para ${(await reenviarAvisosAssinatura(envio.id)).reenviados} pessoa(s) que ainda não assinaram.`)}>
                            <Mail className="h-4 w-4" /> Cobrar quem falta
                          </button>
                        )}
                        <button type="button" disabled={ocupado === envio.id} onClick={() => cancelar(envio)}
                          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60 sm:ml-auto dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/20">
                          <Ban className="h-4 w-4" /> Cancelar envio
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PageContainer>
  );
}
