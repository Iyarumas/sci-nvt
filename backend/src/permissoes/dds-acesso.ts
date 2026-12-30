import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';

/**
 * Acesso ao DDS: só o desenvolvedor e quem ele liberar, inclusive entre os administradores. Fica fora do catálogo da
 * grade de propósito: lá todo administrador tem acesso total e pode mudar as permissões dos outros.
 * A liberação é uma linha em permissao_usuario com esta ação.
 */
export const ACAO_DDS = 'dds.usar';

export const ehDesenvolvedor = (user: AuthUser | undefined): boolean => user?.role === 'desenvolvedor';

/** Contas que não podem ser liberadas: a Central tem menu próprio e quem está sem função não usa o sistema. */
export const PAPEIS_SEM_DDS = ['desenvolvedor', 'comunicante', 'sem_funcao'];

export async function podeUsarDds(database: Pick<DatabaseService, 'query'>, user: AuthUser | undefined): Promise<boolean> {
  if (!user) return false;
  if (ehDesenvolvedor(user)) return true;
  if (PAPEIS_SEM_DDS.includes(user.role)) return false;
  const r = await database.query(
    `SELECT 1 FROM permissao_usuario WHERE usuario_id = $1 AND acao = $2 AND alcance = 'todas'`,
    [String(user.id), ACAO_DDS],
  );
  return r.rows.length > 0;
}

export async function exigirAcessoDds(database: Pick<DatabaseService, 'query'>, user: AuthUser | undefined): Promise<void> {
  if (!(await podeUsarDds(database, user))) throw new ForbiddenException('Você não tem acesso ao DDS.');
}
