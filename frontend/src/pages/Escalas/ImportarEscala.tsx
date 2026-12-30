import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Loader2, RefreshCw, Upload, XCircle } from 'lucide-react';
import { useContextoOperacional } from '../../hooks/useContextoOperacional';
import { lerTextosPdf } from '../../lib/lerTextosPdf';
import { listarBombeirosSemFoto } from '../../services/bombeiroService';
import { gerarNomesMes, listarCompletas, novaConfigId, salvarCompleta } from '../../services/escalaMensalService';
import { listarFeriasGozo } from '../../services/feriasService';
import { listarVigencias } from '../../services/vigenciaSubstituicaoService';
import type { Bombeiro } from '../../types/bombeiro';
import type { EscalaMensalCompleta } from '../../types/escalaMensal';
import { formatarDataBR } from '../../utils/datas';
import { equipesNoDia, horarioPlantaoPorEquipe } from '../../utils/equipes';
import { conferirEscala, identificarEquipe, type ItemConferencia, type ResultadoConferencia } from '../../utils/escalaPdfConferencia';
import { EscalaPdfIlegivel, interpretarEscala, type EscalaLida } from '../../utils/escalaPdfLeitura';

const MESES = gerarNomesMes();
const EQUIPES = ['Alfa', 'Bravo', 'Charlie', 'Delta'];
const TAMANHO_MAXIMO = 10 * 1024 * 1024;

const cartao = 'rounded-2xl border border-graphite-200/60 bg-white/80 p-4 dark:border-border-dark dark:bg-surface-card';
const botaoSecundario = 'inline-flex items-center justify-center gap-2 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2.5 text-sm font-medium text-graphite-700 transition-colors hover:bg-graphite-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200 dark:hover:bg-surface-hover';
const botaoPrincipal = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-aviation-500/20 disabled:cursor-not-allowed disabled:opacity-50';
const seletor = 'w-full rounded-xl border border-graphite-300/60 bg-white px-3 py-2 text-sm text-graphite-900 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100';

interface Conferida {
  resultado: ResultadoConferencia;
  ativos: Bombeiro[];
  /** Escala que já existe para a mesma equipe e mês: a importação substitui essa. */
  existente: EscalaMensalCompleta | null;
}

function ListaItens({ itens, tom }: { itens: ItemConferencia[]; tom: 'erro' | 'aviso' }) {
  const Icone = tom === 'erro' ? XCircle : AlertTriangle;
  const cor = tom === 'erro' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400';
  return (
    <ul className="divide-y divide-graphite-200/60 dark:divide-border-dark">
      {itens.map((item, i) => (
        <li key={i} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <Icone className={`mt-0.5 h-4 w-4 shrink-0 ${cor}`} aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-graphite-900 dark:text-graphite-100">{item.area}{item.onde ? ` · ${item.onde}` : ''}</p>
            <p className="text-graphite-700 dark:text-graphite-300">{item.problema}</p>
            {item.comoArrumar && <p className="mt-0.5 text-graphite-500 dark:text-graphite-400">Como arrumar: {item.comoArrumar}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Previa({ completa }: { completa: EscalaMensalCompleta }) {
  const nome = (veiculo: string, funcao: string) => completa.config.pessoas.find(p => p.veiculo === veiculo && p.funcaoNoVeiculo === funcao)?.nomeGuerra || '-';
  const viaturas = [
    { titulo: 'CRS', linhas: [['BA-MC', nome('crs', 'BaMc')], ['BA-LR', nome('crs', 'BaLr')], ['BA-2', nome('crs', 'Ba2-1')], ['BA-2', nome('crs', 'Ba2-2')]] },
    { titulo: 'CCI F2', linhas: [['BA-MC', nome('cciF2', 'BaMc')], ['BA-CE', nome('cciF2', 'BaCe')], ['BA-2', nome('cciF2', 'Ba2')]] },
    { titulo: 'CCI F3', linhas: [['BA-MC', nome('cciF3', 'BaMc')], ['BA-2', nome('cciF3', 'Ba2-1')], ['BA-2', nome('cciF3', 'Ba2-2')]] },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {viaturas.map(v => (
          <section key={v.titulo} className={cartao}>
            <h4 className="mb-2 text-sm font-bold text-graphite-900 dark:text-graphite-100">{v.titulo}</h4>
            <dl className="space-y-1 text-sm">
              {v.linhas.map(([funcao, pessoa], i) => (
                <div key={i} className="flex justify-between gap-3">
                  <dt className="text-graphite-500 dark:text-graphite-400">{funcao}</dt>
                  <dd className="font-medium text-graphite-900 dark:text-graphite-100">{pessoa}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <section className={cartao}>
        <h4 className="mb-2 text-sm font-bold text-graphite-900 dark:text-graphite-100">Conservação e responsabilidades</h4>
        <dl className="grid gap-x-8 gap-y-1 text-sm md:grid-cols-2">
          {[
            ...completa.faxinaMensal.map(f => [f.local, f.pessoaNomeGuerra]),
            ...completa.responsabilidades.map(r => [r.descricao, r.pessoaNomeGuerra]),
          ].map(([local, pessoa]) => (
            <div key={local} className="flex justify-between gap-3 border-b border-graphite-100 py-1 dark:border-border-dark">
              <dt className="text-graphite-500 dark:text-graphite-400">{local}</dt>
              <dd className="text-right font-medium text-graphite-900 dark:text-graphite-100">{pessoa}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={cartao}>
        <h4 className="mb-2 text-sm font-bold text-graphite-900 dark:text-graphite-100">Escala de rádio · {completa.paradas.length} plantões</h4>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Escala de rádio, plantão por plantão">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-graphite-300 text-left dark:border-border-dark">
                <th scope="col" className="sticky left-0 bg-white px-2 py-1.5 dark:bg-surface-card">Horário</th>
                {completa.paradas.map(p => <th key={p.dia} scope="col" className="whitespace-nowrap px-2 py-1.5 tabular-nums">{formatarDataBR(p.data).slice(0, 5)}</th>)}
              </tr>
            </thead>
            <tbody>
              {completa.paradas[0].radio.map((slot, i) => (
                <tr key={slot.horario} className="border-b border-graphite-100 dark:border-border-dark">
                  <th scope="row" className="sticky left-0 whitespace-nowrap bg-white px-2 py-1.5 text-left font-medium tabular-nums dark:bg-surface-card">{slot.horario}–{slot.horarioFim}</th>
                  {completa.paradas.map(p => (
                    <td key={p.dia} className={`whitespace-nowrap px-2 py-1.5 ${p.radio[i]?.fixo ? 'font-bold' : ''}`}>{p.radio[i]?.pessoaNomeGuerra || '-'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** Importa a escala mensal de um PDF: lê, confere com o efetivo do mês e só salva depois da prévia. */
export function ImportarEscala({ onSalva, onCancelar }: { onSalva: (configId: string) => Promise<void>; onCancelar: () => void }) {
  const { canManageEquipe } = useContextoOperacional();
  const input = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState('');
  const [lida, setLida] = useState<EscalaLida | null>(null);
  const [equipe, setEquipe] = useState('');
  const [escolhidos, setEscolhidos] = useState<Record<string, string>>({});
  const [conferida, setConferida] = useState<Conferida | null>(null);
  const [ocupado, setOcupado] = useState<'lendo' | 'conferindo' | 'salvando' | null>(null);
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(false);

  /** Busca o cadastro de novo a cada conferência: a pessoa pode ter acabado de arrumar no sistema. */
  async function conferir(escala: EscalaLida, naEquipe: string, nomes: Record<string, string>): Promise<Conferida> {
    const [bombeiros, feriasGozo, vigencias, completas] = await Promise.all([
      listarBombeirosSemFoto({ comCursos: true }), listarFeriasGozo(), listarVigencias({ ativa: true }), listarCompletas(),
    ]);
    const equipeFinal = naEquipe || identificarEquipe(escala);
    const existente = completas
      .filter(c => c.config.equipe === equipeFinal && c.config.mes === escala.mes && c.config.ano === escala.ano)
      .sort((a, b) => b.config.updatedAt.localeCompare(a.config.updatedAt))[0] ?? null;
    return {
      resultado: conferirEscala({
        lida: escala, bombeiros, feriasGozo, vigencias, escolhidos: nomes, equipe: equipeFinal,
        configId: existente?.config.id || novaConfigId(), createdAt: existente?.config.createdAt,
      }),
      ativos: bombeiros.filter(b => !b.dataDesligamento).sort((a, b) => a.nomeGuerra.localeCompare(b.nomeGuerra, 'pt-BR')),
      existente,
    };
  }

  async function reconferir(escala: EscalaLida, naEquipe = equipe, nomes = escolhidos) {
    setOcupado('conferindo');
    setErro('');
    try {
      setConferida(await conferir(escala, naEquipe, nomes));
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível conferir com o cadastro. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  async function receber(file: File | undefined) {
    if (!file || ocupado) return;
    setErro('');
    setLida(null);
    setConferida(null);
    setEquipe('');
    setEscolhidos({});
    setArquivo(file.name);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErro('Escolha um arquivo PDF. Foto ou print não serve, porque um nome pode ser lido errado.');
      return;
    }
    if (file.size > TAMANHO_MAXIMO) {
      setErro('O PDF tem mais de 10 MB. Gere a escala direto do sistema, sem escanear.');
      return;
    }
    setOcupado('lendo');
    let escala: EscalaLida;
    try {
      escala = interpretarEscala(await lerTextosPdf(await file.arrayBuffer()));
    } catch (err) {
      setErro(err instanceof EscalaPdfIlegivel ? err.message : 'Não foi possível abrir este PDF. Gere o arquivo de novo e tente outra vez.');
      setOcupado(null);
      return;
    }
    setLida(escala);
    await reconferir(escala, '', {});
  }

  async function confirmar() {
    if (!lida || ocupado) return;
    setOcupado('salvando');
    setErro('');
    try {
      // Confere mais uma vez com o cadastro de agora: algo pode ter mudado com a prévia aberta.
      const atual = await conferir(lida, equipe, escolhidos);
      const mudouDestino = atual.existente?.config.id !== conferida?.existente?.config.id;
      if (!atual.resultado.completa || mudouDestino || !canManageEquipe(atual.resultado.equipe)) {
        setConferida(atual);
        setErro('Algo mudou no sistema depois da prévia. Confira de novo antes de confirmar.');
        return;
      }
      await salvarCompleta(atual.resultado.completa);
      await onSalva(atual.resultado.completa.config.id);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível salvar a escala.');
    } finally {
      setOcupado(null);
    }
  }

  const resultado = conferida?.resultado;
  const semPermissao = !!resultado?.equipe && !canManageEquipe(resultado.equipe);
  const horario = resultado?.equipe ? horarioPlantaoPorEquipe(resultado.equipe) : null;
  const diasPlantao = resultado?.equipe
    ? (equipesNoDia(new Date(resultado.ano, resultado.mes - 1, 1, 12)) as readonly string[]).includes(resultado.equipe) ? 'dias ímpares' : 'dias pares'
    : '';

  return (
    <div className="space-y-4">
      <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={e => { void receber(e.target.files?.[0]); e.target.value = ''; }} />

      {!resultado && (
        <button type="button" disabled={!!ocupado} onClick={() => input.current?.click()}
          onDragOver={e => { e.preventDefault(); setArrastando(true); }}
          onDragLeave={() => setArrastando(false)}
          onDrop={e => { e.preventDefault(); setArrastando(false); void receber(e.dataTransfer.files[0]); }}
          className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${arrastando ? 'border-aviation-500 bg-aviation-50 dark:bg-aviation-900/20' : 'border-graphite-300 bg-white/60 hover:border-aviation-400 dark:border-border-dark dark:bg-surface-card'}`}>
          {ocupado ? <Loader2 className="h-8 w-8 animate-spin text-aviation-600" /> : <FileUp className="h-8 w-8 text-aviation-600 dark:text-aviation-400" />}
          <span className="text-base font-semibold text-graphite-900 dark:text-graphite-100">
            {ocupado === 'lendo' ? 'Lendo a escala...' : ocupado ? 'Conferindo com o sistema...' : 'Escolha o PDF da escala ou arraste aqui'}
          </span>
          <span className="max-w-prose text-sm text-graphite-500 dark:text-graphite-400">
            O mês e a equipe são reconhecidos sozinhos. Nada é salvo antes de você ver a prévia e confirmar.
          </span>
        </button>
      )}

      {erro && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{erro}</span>
        </div>
      )}
      {lida && !resultado && !ocupado && (
        <button type="button" className={botaoSecundario} onClick={() => void reconferir(lida)}><RefreshCw className="h-4 w-4" /> Conferir de novo</button>
      )}

      {lida && resultado && (
        <>
          <div className={cartao}>
            <p className="text-xs text-graphite-500 dark:text-graphite-400">{arquivo}</p>
            {resultado.equipe ? (
              <p className="text-base font-semibold text-graphite-900 dark:text-graphite-100">
                {resultado.equipe} · {MESES[resultado.mes - 1]} de {resultado.ano} · {horario?.turno}, {horario?.horarioInicio} às {horario?.horarioTermino} · {diasPlantao}
              </p>
            ) : (
              <label className="mt-1 block text-sm text-graphite-700 dark:text-graphite-300">
                Não consegui reconhecer a equipe desta escala de {MESES[resultado.mes - 1]} de {resultado.ano}. Escolha:
                <select value="" disabled={!!ocupado} className={`${seletor} mt-2 max-w-xs`}
                  onChange={e => { setEquipe(e.target.value); void reconferir(lida, e.target.value); }}>
                  <option value="" disabled>Selecionar equipe</option>
                  {EQUIPES.map(eq => <option key={eq} value={eq}>{eq}</option>)}
                </select>
              </label>
            )}
          </div>

          {semPermissao && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
              Esta escala é da {resultado.equipe}. Você só pode salvar escalas mensais da sua equipe.
            </div>
          )}

          {resultado.erros.length > 0 && (
            <section className="rounded-2xl border border-red-200 bg-white p-4 dark:border-red-900 dark:bg-surface-card" aria-live="polite">
              <h3 className="text-base font-bold text-graphite-900 dark:text-graphite-100">
                {resultado.erros.length === 1 ? '1 divergência com o sistema' : `${resultado.erros.length} divergências com o sistema`}
              </h3>
              <p className="mb-3 text-sm text-graphite-600 dark:text-graphite-300">Arrume os pontos abaixo antes de colocar a escala.</p>
              <ListaItens itens={resultado.erros} tom="erro" />
            </section>
          )}

          {resultado.nomesSemPessoa.length > 0 && (
            <section className={cartao}>
              <h3 className="mb-1 text-base font-bold text-graphite-900 dark:text-graphite-100">Quem são estas pessoas?</h3>
              <p className="mb-3 text-sm text-graphite-600 dark:text-graphite-300">Se o nome só está escrito diferente, escolha a pessoa do cadastro.</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {resultado.nomesSemPessoa.map(nome => (
                  <label key={nome} className="block text-sm font-medium text-graphite-700 dark:text-graphite-300">
                    {nome}
                    <select value={escolhidos[nome] || ''} disabled={!!ocupado} className={`${seletor} mt-1`}
                      onChange={e => {
                        const novos = { ...escolhidos, [nome]: e.target.value };
                        setEscolhidos(novos);
                        void reconferir(lida, equipe, novos);
                      }}>
                      <option value="">Selecionar pessoa</option>
                      {conferida.ativos.map(b => <option key={b.id} value={b.id}>{b.nomeGuerra} · {b.cargo} · {b.equipe}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </section>
          )}

          {resultado.completa && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300" role="status">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /> Tudo certo com o sistema. Confira a prévia e confirme.
            </div>
          )}

          {resultado.avisos.length > 0 && (
            <details className="rounded-2xl border border-amber-200 bg-white p-4 dark:border-amber-900 dark:bg-surface-card" open={resultado.avisos.length <= 6}>
              <summary className="cursor-pointer text-base font-bold text-graphite-900 dark:text-graphite-100">
                {resultado.avisos.length === 1 ? '1 aviso' : `${resultado.avisos.length} avisos`} <span className="text-sm font-normal text-graphite-500 dark:text-graphite-400">(não impedem de salvar)</span>
              </summary>
              <div className="mt-3"><ListaItens itens={resultado.avisos} tom="aviso" /></div>
            </details>
          )}

          {resultado.completa && <Previa completa={resultado.completa} />}

          {resultado.completa && conferida.existente && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Já existe uma escala da {resultado.equipe} para {MESES[resultado.mes - 1]} de {resultado.ano}. Ao confirmar, ela será substituída por esta.
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={botaoSecundario} disabled={!!ocupado} onClick={onCancelar}>Cancelar</button>
            <button type="button" className={botaoSecundario} disabled={!!ocupado} onClick={() => input.current?.click()}><Upload className="h-4 w-4" /> Enviar outro PDF</button>
            <button type="button" className={botaoSecundario} disabled={!!ocupado} onClick={() => void reconferir(lida)}>
              <RefreshCw className={`h-4 w-4 ${ocupado === 'conferindo' ? 'animate-spin' : ''}`} /> {ocupado === 'conferindo' ? 'Conferindo...' : 'Conferir de novo'}
            </button>
            <button type="button" className={botaoPrincipal} disabled={!!ocupado || !resultado.completa || semPermissao} onClick={() => void confirmar()}>
              {ocupado === 'salvando' ? 'Salvando...' : conferida.existente && resultado.completa ? 'Substituir escala' : 'Confirmar escala'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
