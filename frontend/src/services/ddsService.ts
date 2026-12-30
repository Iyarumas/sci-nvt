import { supabase } from '../lib/supabase';
import type { DdsSalvo } from '../utils/ddsLista';

const TABLE = 'dds';

function rowToDds(row: Record<string, unknown>): DdsSalvo {
  return {
    id: row.id as string,
    assunto: (row.assunto as string) || '',
    mes: Number(row.mes),
    ano: Number(row.ano),
    pessoas: (row.pessoas as DdsSalvo['pessoas']) ?? [],
    retiradas: (row.retiradas as string[]) ?? [],
    createdAt: (row.created_at as string) || '',
  };
}

/** Do mais novo para o mais antigo, no mês e no ano pedidos (sem um deles, todos). */
export async function listarDds(filtro?: { mes?: number; ano?: number }): Promise<DdsSalvo[]> {
  if (!supabase) throw new Error('Supabase não configurado. Verifique as credenciais no arquivo .env');
  let query = supabase.from(TABLE).select('*').order('created_at', { ascending: false });
  // Sem filtro nenhum: basta o último, que é o ponto de partida do próximo.
  if (!filtro) query = query.limit(1);
  if (filtro?.mes) query = query.eq('mes', filtro.mes);
  if (filtro?.ano) query = query.eq('ano', filtro.ano);
  const { data, error } = await query;
  if (error) throw new Error((error as { message?: string }).message || 'Não foi possível buscar os DDS.');
  return ((data as Record<string, unknown>[] | null) ?? []).map(rowToDds);
}

const falha = (error: unknown, padrao: string) => new Error((error as { message?: string }).message || padrao);

/** Guarda a lista conferida. Com id, atualiza o mesmo DDS (quem voltou, corrigiu e mandou de novo). */
export async function salvarDds(dados: Omit<DdsSalvo, 'id' | 'createdAt'> & { criadoPor: string }, id?: string): Promise<string> {
  if (!supabase) throw new Error('Supabase não configurado. Verifique as credenciais no arquivo .env');
  const linha = {
    assunto: dados.assunto.trim(),
    mes: dados.mes,
    ano: dados.ano,
    // Colunas jsonb: a lista vai como texto JSON (o banco leria um array como lista do Postgres).
    pessoas: JSON.stringify(dados.pessoas),
    retiradas: JSON.stringify(dados.retiradas),
  };
  if (id) {
    const { error } = await supabase.from(TABLE).update({ ...linha, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw falha(error, 'Não foi possível guardar o DDS.');
    return id;
  }
  const { data, error } = await supabase.from(TABLE).insert({ ...linha, created_by: dados.criadoPor }).select().single();
  if (error) throw falha(error, 'Não foi possível guardar o DDS.');
  return (data as { id: string }).id;
}

/** Só apaga DDS que não está enviado; o servidor recusa os outros. */
export async function excluirDds(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado. Verifique as credenciais no arquivo .env');
  const { error } = await supabase.from(TABLE).delete().eq('id', id);
  if (error) throw falha(error, 'Não foi possível excluir o DDS.');
}
