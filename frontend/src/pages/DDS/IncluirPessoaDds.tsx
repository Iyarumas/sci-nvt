import { useState, type FormEvent } from 'react';
import { criarPessoaIncluida, SITUACOES_DDS, type PessoaDds, type SituacaoDds } from '../../utils/ddsLista';

const campo = 'mt-1 min-h-11 w-full rounded-xl border border-graphite-300/60 bg-white px-3 py-2 text-sm text-graphite-900 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100';
const rotulo = 'block text-sm font-medium text-graphite-900 dark:text-graphite-100';

/** Coloca no DDS alguém que não está no efetivo. Vale só para o documento: não mexe no cadastro nem na escala. */
export function IncluirPessoaDds({ doSistema, pessoas, onIncluir, onFechar }: {
  doSistema: PessoaDds[];
  pessoas: PessoaDds[];
  onIncluir: (pessoa: PessoaDds) => void;
  onFechar: () => void;
}) {
  const [nome, setNome] = useState('');
  const [cargo, setCargo] = useState('');
  const [situacao, setSituacao] = useState<SituacaoDds>('assina');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');

  function salvar(e: FormEvent) {
    e.preventDefault();
    const resultado = criarPessoaIncluida({ nome, cargo, situacao, email }, doSistema, pessoas);
    if (typeof resultado === 'string') setErro(resultado);
    else onIncluir(resultado);
  }

  return (
    <form onSubmit={salvar} onChange={() => setErro('')} noValidate aria-label="Incluir pessoa" className="space-y-4 rounded-2xl border border-graphite-200/60 bg-white/80 p-5 dark:border-border-dark dark:bg-surface-card">
      <div>
        <h2 className="text-base font-semibold text-graphite-900 dark:text-graphite-100">Incluir pessoa</h2>
        <p className="text-sm text-graphite-600 dark:text-graphite-400">Para quem não está no efetivo. Vale só para o DDS, não muda o cadastro nem a escala.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={rotulo}>Nome completo<input autoFocus className={campo} value={nome} maxLength={60} autoComplete="off" onChange={e => setNome(e.target.value)} /></label>
        <label className={rotulo}>Cargo<input className={campo} value={cargo} maxLength={10} autoComplete="off" placeholder="Ex.: BA-2, APOC" onChange={e => setCargo(e.target.value)} /></label>
        <label className={rotulo}>Situação
          <select className={campo} value={situacao} onChange={e => setSituacao(e.target.value as SituacaoDds)}>
            {SITUACOES_DDS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        {situacao === 'assina' && (
          <label className={rotulo}>E-mail para assinar<input type="email" className={campo} value={email} autoComplete="off" onChange={e => setEmail(e.target.value)} /></label>
        )}
      </div>
      {erro && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-graphite-300/60 bg-white/80 px-4 py-2 text-sm font-medium text-graphite-700 transition-colors hover:bg-graphite-50 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200 dark:hover:bg-surface-hover">Fechar</button>
        <button type="submit" className="min-h-11 rounded-xl bg-aviation-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-aviation-700">Colocar na lista</button>
      </div>
    </form>
  );
}
