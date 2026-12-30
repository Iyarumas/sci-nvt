import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAcessoDds } from '../../hooks/useAcessoDds';

/** Tela do DDS: quem não foi liberado volta para o início, mesmo digitando o endereço. */
export function AcessoDds({ children }: { children: ReactNode }) {
  const pode = useAcessoDds();
  if (pode === null) return <p role="status" className="p-6 text-sm text-graphite-600 dark:text-graphite-400">Carregando...</p>;
  return pode ? <>{children}</> : <Navigate to="/" replace />;
}
