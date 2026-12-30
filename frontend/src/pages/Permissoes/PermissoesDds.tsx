import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ROLE_LABELS, type UserRole } from '../../context/AuthContext';
import { liberarDds, listarUsuariosDds, type UsuarioDds } from '../../services/permissoesService';

const mensagem = (err: unknown, padrao: string) => (err instanceof Error ? err.message : padrao);

/** Quem pode usar o DDS. Só o desenvolvedor vê esta parte; quem é liberado não vê nem muda. */
export function PermissoesDds() {
  const [usuarios, setUsuarios] = useState<UsuarioDds[] | null>(null);
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    listarUsuariosDds().then(setUsuarios).catch(err => setErro(mensagem(err, 'Não foi possível buscar os usuários.')));
  }, []);

  const liberados = usuarios?.filter(u => u.liberado).length ?? 0;
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    return (usuarios ?? []).filter(u => `${u.nome} ${u.username} ${u.equipe ?? ''}`.toLocaleLowerCase('pt-BR').includes(termo));
  }, [busca, usuarios]);

  async function mudar(u: UsuarioDds) {
    setSalvando(u.id);
    setErro('');
    try {
      setUsuarios(await liberarDds(u.id, !u.liberado));
    } catch (err) {
      setErro(mensagem(err, 'Não foi possível mudar o acesso.'));
    } finally {
      setSalvando(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-graphite-200/60 bg-white/80 p-4 dark:border-border-dark dark:bg-surface-card">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="font-semibold text-graphite-900 dark:text-graphite-100" aria-live="polite">
            {liberados === 0 ? 'Só você usa o DDS' : `Você e mais ${liberados} ${liberados === 1 ? 'pessoa usam' : 'pessoas usam'} o DDS`}
          </h2>
          <p className="text-sm text-graphite-600 dark:text-graphite-400">Quem você liberar pode ver, criar, enviar e cancelar DDS, mas não vê esta parte nem libera outras pessoas. A mudança vale na hora.</p>
        </div>
        <label className="relative w-full sm:w-64">
          <span className="sr-only">Buscar usuário</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-graphite-500" aria-hidden="true" />
          <input type="search" placeholder="Buscar nome ou equipe" value={busca} onChange={e => setBusca(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-graphite-300/60 bg-white py-2 pl-9 pr-3 text-sm text-graphite-900 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100" />
        </label>
      </div>
      {erro && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">{erro}</p>}
      {!usuarios ? !erro && <p role="status" className="text-sm text-graphite-600 dark:text-graphite-400">Buscando os usuários...</p> : (
        <ul className="divide-y divide-graphite-200/60 rounded-2xl border border-graphite-200/60 bg-white/80 dark:divide-border-dark dark:border-border-dark dark:bg-surface-card">
          {filtrados.map(u => (
            <li key={u.id}>
              <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-graphite-900 dark:text-graphite-100">{u.nome}</span>
                  <span className="block text-xs text-graphite-600 dark:text-graphite-400">{ROLE_LABELS[u.papel as UserRole] ?? u.papel}{u.equipe ? ` · ${u.equipe}` : ''}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={`text-sm ${u.liberado ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-graphite-600 dark:text-graphite-400'}`}>{u.liberado ? 'Liberado' : 'Sem acesso'}</span>
                  <input type="checkbox" aria-label={`Liberar o DDS para ${u.nome}`} checked={u.liberado} disabled={salvando !== null} onChange={() => void mudar(u)}
                    className="h-5 w-5 accent-aviation-600 disabled:opacity-60" />
                </span>
              </label>
            </li>
          ))}
          {!filtrados.length && <li className="p-6 text-center text-sm text-graphite-600 dark:text-graphite-400">Nenhum usuário com esse nome.</li>}
        </ul>
      )}
    </section>
  );
}
