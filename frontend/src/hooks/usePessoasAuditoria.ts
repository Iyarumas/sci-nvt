import { useEffect, useMemo, useState } from 'react';
import { listarUsuarios, type Usuario } from '../services/usuarioService';
import { montarPessoasAuditoria, type PessoaAuditoria } from '../utils/auditoria';

const SEM_BOMBEIROS: PessoaAuditoria[] = [];

/**
 * Pessoas para o "Criado por" e afins. O registro guarda o login; juntando as contas ao cadastro aparece o
 * nome da pessoa (ou "Central Delta", na conta da central), nunca o login.
 */
export function usePessoasAuditoria(bombeiros: PessoaAuditoria[] = SEM_BOMBEIROS): PessoaAuditoria[] {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);

  useEffect(() => {
    let ativo = true;
    listarUsuarios().then(lista => { if (ativo) setUsuarios(lista); }).catch(() => {});
    return () => { ativo = false; };
  }, []);

  return useMemo(() => montarPessoasAuditoria(bombeiros, usuarios), [bombeiros, usuarios]);
}
