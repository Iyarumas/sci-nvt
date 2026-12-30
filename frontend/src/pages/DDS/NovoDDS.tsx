import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileUp, Loader2, Search, Send, UserMinus, UserPlus, XCircle } from 'lucide-react';
import { lerTextosPdf } from '../../lib/lerTextosPdf';
import { listarBombeirosSemFoto } from '../../services/bombeiroService';
import { enviarParaAssinatura, previaEnvioAssinatura, type PreviaSignatario } from '../../services/autentiqueEnviosService';
import { listarDds, salvarDds } from '../../services/ddsService';
import { gerarPdfDds, linhasAssinaturaDds } from '../../services/ddsPdfService';
import { listarFeriasGozo } from '../../services/feriasService';
import { listarSubstituicoesTemporarias } from '../../services/substituicaoTemporariaService';
import { listarVigencias } from '../../services/vigenciaSubstituicaoService';
import { formatarDataBR, hojeLocalISO } from '../../utils/datas';
import { aproveitarDdsAnterior, FolhaDdsIlegivel, lerFolhaDds, mesDaFolha, montarListaDds, pessoasParaSalvar, porNaLista, problemaNoEmail, SITUACOES_DDS, type DdsSalvo, type FolhaDds, type PessoaDds, type SituacaoDds } from '../../utils/ddsLista';
import { useAuth } from '../../context/AuthContext';
import { ConfirmarEnvioModal } from '../RegistrosDiarios/PTRBAAssinaturas';
import { IncluirPessoaDds } from './IncluirPessoaDds';

const TAMANHO_MAXIMO = 10 * 1024 * 1024;
const ETAPAS = ['Folha da empresa', 'Conferir as pessoas', 'Prévia e envio'];

const cartao = 'rounded-2xl border border-graphite-200/60 bg-white/80 dark:border-border-dark dark:bg-surface-card';
const botaoSecundario = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2 text-sm font-medium text-graphite-700 transition-colors hover:bg-graphite-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200 dark:hover:bg-surface-hover';
const botaoPrincipal = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-aviation-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-aviation-700 disabled:cursor-not-allowed disabled:opacity-50';
const campoBase = 'min-h-11 w-full rounded-xl border px-3 py-2 text-sm';
const corCampo = 'border-graphite-300/60 bg-white text-graphite-900 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100';
const campo = `${campoBase} ${corCampo}`;
const textoFraco = 'text-graphite-600 dark:text-graphite-400';
const textoForte = 'text-graphite-900 dark:text-graphite-100';

const COR_SITUACAO: Record<SituacaoDds, string> = {
  assina: corCampo,
  ferias: 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200',
  inss: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200',
  afastado: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-900/20 dark:text-red-200',
};

const contar = (pessoas: PessoaDds[], situacao: SituacaoDds) => pessoas.filter(p => p.situacao === situacao).length;
const mensagem = (err: unknown, padrao: string) => (err instanceof Error ? err.message : padrao);

function resumo(pessoas: PessoaDds[]): string {
  const afastados = contar(pessoas, 'afastado');
  return [
    `${contar(pessoas, 'assina')} assinam`,
    `${contar(pessoas, 'ferias')} de férias`,
    `${contar(pessoas, 'inss')} no INSS`,
    ...(afastados ? [`${afastados} com outro afastamento`] : []),
  ].join(', ');
}

/** Desenha as páginas do PDF na tela (funciona também no celular, onde o PDF embutido não abre). */
function PaginasPdf({ pdf }: { pdf: Uint8Array<ArrayBuffer> }) {
  const area = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let cancelado = false;
    let destruir: (() => void) | undefined;
    void (async () => {
      try {
        const { default: pdfjsLib } = await import('../../lib/pdfjs-setup');
        const tarefa = pdfjsLib.getDocument({ data: pdf.slice() });
        destruir = () => { void tarefa.destroy(); };
        const doc = await tarefa.promise;
        const telas: HTMLCanvasElement[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const pagina = await doc.getPage(n);
          const viewport = pagina.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = 'w-full rounded-lg border border-graphite-200 bg-white dark:border-border-dark';
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `Página ${n} de ${doc.numPages}`);
          await pagina.render({ canvas, viewport }).promise;
          if (cancelado) return;
          telas.push(canvas);
        }
        area.current?.replaceChildren(...telas);
      } catch {
        if (!cancelado) setErro(true);
      }
    })();
    return () => { cancelado = true; destruir?.(); };
  }, [pdf]);
  if (erro) return <p className={`p-4 text-sm ${textoFraco}`}>Não foi possível mostrar a prévia aqui. Use “Baixar PDF” para conferir.</p>;
  return (
    <div ref={area} className="grid gap-4 lg:grid-cols-2">
      <p className={`p-4 text-sm ${textoFraco}`} role="status">Montando a prévia...</p>
    </div>
  );
}

export function NovoDDS({ onVoltar, onEnviado }: { onVoltar: () => void; onEnviado: (mesAno: string, pessoas: number) => void }) {
  const { user } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [arquivo, setArquivo] = useState<{ nome: string; dados: ArrayBuffer; folha: FolhaDds } | null>(null);
  const [assunto, setAssunto] = useState('');
  const [mesAno, setMesAno] = useState(() => hojeLocalISO().slice(0, 7));
  const [anterior, setAnterior] = useState<DdsSalvo>();
  const [doSistema, setDoSistema] = useState<PessoaDds[]>([]);
  const [pessoas, setPessoas] = useState<PessoaDds[]>([]);
  const [busca, setBusca] = useState('');
  const [pdf, setPdf] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [conferido, setConferido] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const [incluindo, setIncluindo] = useState(false);
  /** Guardado antes do envio; voltar e corrigir atualiza o mesmo DDS em vez de criar outro. */
  const [salvoId, setSalvoId] = useState<string>();
  /** Janela de envio: undefined fechada, null buscando os e-mails. */
  const [assinantes, setAssinantes] = useState<PreviaSignatario[] | null>();
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  // Cada etapa começa do topo; a lista é comprida e o botão fica no fim dela.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [etapa]);

  const originais = useMemo(() => new Map(doSistema.map(p => [p.id, p])), [doSistema]);
  const retiradas = useMemo(() => {
    const dentro = new Set(pessoas.map(p => p.id));
    return doSistema.filter(p => !dentro.has(p.id));
  }, [doSistema, pessoas]);
  const aproveitadas = pessoas.filter(p => p.repetida).length + retiradas.filter(p => anterior?.retiradas.includes(p.id)).length;
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return termo ? pessoas.filter(p => `${p.nome} ${p.cargo} ${p.equipe}`.toLocaleLowerCase('pt-BR').includes(termo)) : pessoas;
  }, [busca, pessoas]);

  async function receber(file: File | undefined) {
    if (!file || ocupado) return;
    setErro('');
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return setErro('Escolha o PDF da folha do DDS.');
    if (file.size > TAMANHO_MAXIMO) return setErro('O PDF tem mais de 10 MB. Use o arquivo que a empresa manda, sem escanear.');
    setOcupado(true);
    try {
      const dados = await file.arrayBuffer();
      const folha = lerFolhaDds(await lerTextosPdf(dados.slice(0)));
      setArquivo({ nome: file.name, dados, folha });
      setAssunto(folha.assunto);
      const lido = mesDaFolha(folha.data);
      if (lido) setMesAno(`${lido.ano}-${String(lido.mes).padStart(2, '0')}`);
    } catch (err) {
      setErro(err instanceof FolhaDdsIlegivel ? err.message : 'Não foi possível abrir este PDF. Baixe o arquivo de novo e tente outra vez.');
    } finally {
      setOcupado(false);
    }
  }

  async function abrirLista() {
    setErro('');
    // Voltar para a folha não pode apagar o que já foi conferido.
    if (pessoas.length) return setEtapa(1);
    setOcupado(true);
    try {
      const [bombeiros, feriasGozo, afastamentos, vigencias, [ultimo]] = await Promise.all([
        listarBombeirosSemFoto(), listarFeriasGozo(), listarSubstituicoesTemporarias(), listarVigencias({ ativa: true }), listarDds(),
      ]);
      const lista = montarListaDds({ bombeiros, feriasGozo, afastamentos, vigencias, data: hojeLocalISO() });
      setDoSistema(lista);
      setAnterior(ultimo);
      setPessoas(aproveitarDdsAnterior(lista, ultimo));
      setEtapa(1);
    } catch (err) {
      setErro(mensagem(err, 'Não foi possível buscar as pessoas. Tente de novo.'));
    } finally {
      setOcupado(false);
    }
  }

  async function abrirPrevia() {
    if (!arquivo) return;
    setErro('');
    const semEmail = pessoas.find(p => p.incluida && p.situacao === 'assina' && problemaNoEmail(p.email ?? ''));
    if (semEmail) {
      setErro(`${semEmail.nome}: ${problemaNoEmail(semEmail.email ?? '')}`);
      window.scrollTo({ top: 0 });
      return;
    }
    setOcupado(true);
    try {
      setPdf(await gerarPdfDds(arquivo.dados, arquivo.folha, pessoas));
      setConferido(false);
      setEtapa(2);
    } catch (err) {
      setErro(mensagem(err, 'Não foi possível montar o documento.'));
    } finally {
      setOcupado(false);
    }
  }

  const mudarSituacao = (id: string, situacao: SituacaoDds) =>
    setPessoas(atual => atual.map(p => (p.id === id ? { ...p, situacao, repetida: false } : p)));
  const mudarEmail = (id: string, email: string) =>
    setPessoas(atual => atual.map(p => (p.id === id ? { ...p, email, repetida: false } : p)));
  const incluir = (pessoa: PessoaDds) => setPessoas(atual => porNaLista(atual, pessoa));

  const nomeArquivo = `DDS - ${(assunto || 'documento').split('|')[0].replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf`;

  // Guarda a lista e busca o e-mail de cada um; nada vai para o Autentique até confirmar na janela.
  async function abrirEnvio() {
    setErro('');
    setErroEnvio(null);
    setAssinantes(null);
    try {
      const [ano, mes] = mesAno.split('-').map(Number);
      const id = await salvarDds({
        assunto, mes, ano, pessoas: pessoasParaSalvar(pessoas, doSistema), retiradas: retiradas.map(p => p.id), criadoPor: user?.username ?? '',
      }, salvoId);
      setSalvoId(id);
      setAssinantes(await previaEnvioAssinatura({ tipo: 'dds', referenciaId: id }));
    } catch (err) {
      setAssinantes(undefined);
      setErro(mensagem(err, 'Não foi possível conferir os e-mails. Nada foi enviado.'));
    }
  }

  async function enviar() {
    if (!pdf || !arquivo || !salvoId || enviando) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      await enviarParaAssinatura({
        tipo: 'dds', referenciaId: salvoId, nomeArquivo, pdf: new Blob([pdf], { type: 'application/pdf' }),
        linhasAssinatura: linhasAssinaturaDds(arquivo.folha.paginas, pessoas),
      });
      onEnviado(mesAno, contar(pessoas, 'assina'));
    } catch (err) {
      setErroEnvio(mensagem(err, 'Não foi possível enviar para assinatura.'));
      setEnviando(false);
    }
  }

  function baixar() {
    if (!pdf) return;
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Etapas">
        {ETAPAS.map((nome, i) => (
          <li key={nome} aria-current={i === etapa ? 'step' : undefined}
            className={i === etapa ? `font-semibold ${textoForte}` : textoFraco}>
            <span className={`mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${i <= etapa ? 'bg-aviation-600 text-white' : 'bg-graphite-200 text-graphite-700 dark:bg-surface-hover dark:text-graphite-300'}`}>{i + 1}</span>
            {nome}
          </li>
        ))}
      </ol>

      {erro && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{erro}</span>
        </div>
      )}

      {etapa === 0 && (
        <>
          <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={e => { void receber(e.target.files?.[0]); e.target.value = ''; }} />
          {!arquivo ? (
            <button type="button" disabled={ocupado} onClick={() => input.current?.click()}
              onDragOver={e => { e.preventDefault(); setArrastando(true); }}
              onDragLeave={() => setArrastando(false)}
              onDrop={e => { e.preventDefault(); setArrastando(false); void receber(e.dataTransfer.files[0]); }}
              className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${arrastando ? 'border-aviation-500 bg-aviation-50 dark:bg-aviation-900/20' : 'border-graphite-300 bg-white/60 hover:border-aviation-400 dark:border-border-dark dark:bg-surface-card'}`}>
              {ocupado ? <Loader2 className="h-8 w-8 animate-spin text-aviation-600" /> : <FileUp className="h-8 w-8 text-aviation-600 dark:text-aviation-400" />}
              <span className={`text-base font-semibold ${textoForte}`}>{ocupado ? 'Lendo a folha...' : 'Escolha o PDF do DDS ou arraste aqui'}</span>
              <span className={`text-sm ${textoFraco}`}>É a folha que a empresa manda. O sistema coloca a lista de presença.</span>
            </button>
          ) : (
            <section className={`${cartao} space-y-4 p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={`min-w-0 break-words text-sm ${textoFraco}`}>{arquivo.nome}</p>
                <button type="button" className={botaoSecundario} disabled={ocupado} onClick={() => input.current?.click()}>Trocar arquivo</button>
              </div>
              <label className={`block text-sm font-medium ${textoForte}`}>
                Assunto
                <input className={`${campo} mt-1`} value={assunto} onChange={e => setAssunto(e.target.value)} />
              </label>
              <label className={`block text-sm font-medium ${textoForte}`}>
                Mês do DDS
                <input type="month" className={`${campo} mt-1 block max-w-xs`} value={mesAno} onChange={e => setMesAno(e.target.value)} />
              </label>
            </section>
          )}
          <div className="flex flex-wrap justify-between gap-3">
            <button type="button" className={botaoSecundario} onClick={onVoltar}>Voltar para os DDS</button>
            <button type="button" className={botaoPrincipal} disabled={!arquivo || !assunto.trim() || !mesAno || ocupado} onClick={() => void abrirLista()}>
              {ocupado && arquivo ? 'Buscando as pessoas...' : 'Conferir as pessoas'}
            </button>
          </div>
        </>
      )}

      {etapa === 1 && (
        <>
          <div className={`${cartao} flex flex-wrap items-center justify-between gap-4 p-4`}>
            <div>
              <p className={`font-semibold ${textoForte}`} aria-live="polite">{pessoas.length} pessoas: {resumo(pessoas)}</p>
              <p className={`text-sm ${textoFraco}`}>Se mais alguém estiver de férias ou afastado, mude na linha da pessoa.</p>
            </div>
            <div className="flex w-full flex-wrap gap-3 sm:w-auto">
            <button type="button" aria-expanded={incluindo} className={`${botaoSecundario} w-full sm:w-auto`} onClick={() => setIncluindo(v => !v)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Incluir pessoa
            </button>
            <label className="relative w-full sm:w-64">
              <span className="sr-only">Buscar pessoa</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-graphite-500" aria-hidden="true" />
              <input type="search" placeholder="Buscar nome ou equipe" className={`${campo} pl-9`} value={busca} onChange={e => setBusca(e.target.value)} />
            </label>
            </div>
          </div>

          {incluindo && (
            <IncluirPessoaDds doSistema={doSistema} pessoas={pessoas} onFechar={() => setIncluindo(false)}
              onIncluir={pessoa => { incluir(pessoa); setBusca(''); setIncluindo(false); }} />
          )}

          {anterior && aproveitadas > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              <p className="min-w-0 flex-1">
                <strong className="font-semibold">{aproveitadas === 1 ? '1 marcação veio' : `${aproveitadas} marcações vieram`} do DDS anterior</strong> ({anterior.assunto.split('|')[0].trim()}, {formatarDataBR(anterior.createdAt)}). Confira se continuam valendo.
              </p>
              <button type="button" className={botaoSecundario} onClick={() => { setAnterior(undefined); setPessoas(atual => atual.filter(p => p.incluida && !p.repetida).reduce(porNaLista, doSistema)); }}>Usar só o cadastro</button>
            </div>
          )}

          <ol className={`${cartao} divide-y divide-graphite-200/60 dark:divide-border-dark`}>
            {filtradas.map(p => {
              const original = originais.get(p.id);
              const alterada = original && original.situacao !== p.situacao;
              return (
                <li key={p.id} className="grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:grid-cols-[2rem_1fr_13rem_auto]">
                  <span className={`text-sm tabular-nums ${textoFraco}`}>{String(pessoas.indexOf(p) + 1).padStart(2, '0')}</span>
                  <div className="min-w-0">
                    <p className={`break-words text-sm font-medium ${textoForte}`}>{p.nome}</p>
                    <p className={`text-xs ${textoFraco}`}>
                      {p.cargo} · {p.equipe}
                      {p.repetida ? <span className="font-medium text-amber-700 dark:text-amber-400"> · Repetido do DDS anterior</span>
                        : p.incluida || alterada ? <span className="font-medium text-aviation-700 dark:text-aviation-400"> · {p.incluida ? 'Incluída por você' : 'Alterado por você'}</span>
                        : p.detalhe && <span className={p.situacao === 'assina' ? 'font-medium text-amber-700 dark:text-amber-400' : ''}> · {p.detalhe}</span>}
                    </p>
                    {p.incluida && p.situacao === 'assina' && (
                      <input type="email" aria-label={`E-mail de ${p.nome}`} placeholder="E-mail para assinar" autoComplete="off" className={`${campo} mt-1 max-w-sm`}
                        value={p.email ?? ''} onChange={e => mudarEmail(p.id, e.target.value)} />
                    )}
                  </div>
                  <select aria-label={`Situação de ${p.nome}`} value={p.situacao} onChange={e => mudarSituacao(p.id, e.target.value as SituacaoDds)}
                    className={`${campoBase} col-span-2 col-start-2 row-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1 ${COR_SITUACAO[p.situacao]}`}>
                    {SITUACOES_DDS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  <button type="button" onClick={() => setPessoas(atual => atual.filter(a => a.id !== p.id))} aria-label={`Tirar ${p.nome} da lista`} title="Tirar da lista"
                    className="col-start-3 row-start-1 inline-flex h-11 w-11 items-center justify-center rounded-xl text-graphite-500 transition-colors hover:bg-red-50 hover:text-red-700 sm:col-start-4 dark:text-graphite-400 dark:hover:bg-red-900/20 dark:hover:text-red-300">
                    <UserMinus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
            {!filtradas.length && <li className={`p-6 text-center text-sm ${textoFraco}`}>{busca ? 'Ninguém com esse nome na lista.' : 'A lista está vazia.'}</li>}
          </ol>

          {retiradas.length > 0 && (
            <section className={`${cartao} p-4`}>
              <h2 className={`text-sm font-semibold ${textoForte}`}>Fora deste DDS</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {retiradas.map(p => (
                  <li key={p.id}><button type="button" className={botaoSecundario} onClick={() => incluir(p)}><UserPlus className="h-4 w-4" aria-hidden="true" /> Incluir {p.nome}</button></li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-wrap justify-between gap-3">
            <button type="button" className={botaoSecundario} disabled={ocupado} onClick={() => setEtapa(0)}>Voltar</button>
            <button type="button" className={botaoPrincipal} disabled={ocupado || !contar(pessoas, 'assina')} onClick={() => void abrirPrevia()}>
              {ocupado ? 'Montando...' : 'Ver a prévia'}
            </button>
          </div>
        </>
      )}

      {etapa === 2 && pdf && (
        <>
          <section className={`${cartao} space-y-4 p-5`}>
            <div>
              <p className={`font-semibold ${textoForte}`}>{assunto}</p>
              <p className={`text-sm ${textoFraco}`}>{pessoas.length} pessoas: {resumo(pessoas)}</p>
            </div>
            <label className={`flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium ${textoForte}`}>
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-aviation-600" checked={conferido} onChange={e => setConferido(e.target.checked)} />
              Conferi a lista: as pessoas, as férias e os afastamentos estão corretos.
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={botaoPrincipal} disabled={!conferido} onClick={() => void abrirEnvio()}>
                <Send className="h-4 w-4" aria-hidden="true" /> Enviar para {contar(pessoas, 'assina')} pessoas
              </button>
              <button type="button" className={botaoSecundario} onClick={baixar}><Download className="h-4 w-4" aria-hidden="true" /> Baixar PDF</button>
              <button type="button" className={botaoSecundario} onClick={() => setEtapa(1)}>Voltar e corrigir</button>
            </div>
            <p className={`text-sm ${textoFraco}`}>Quem está de férias ou afastado não recebe pedido de assinatura.</p>
          </section>
          <PaginasPdf pdf={pdf} />
          {assinantes !== undefined && (
            <ConfirmarEnvioModal titulo={assunto} documento="DDS" assinantes={assinantes} enviando={enviando} erro={erroEnvio}
              onCancelar={() => setAssinantes(undefined)} onConfirmar={() => void enviar()} />
          )}
        </>
      )}
    </>
  );
}
