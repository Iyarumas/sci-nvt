-- DDS (Diálogo de Segurança): cada documento do mês com a lista de presença conferida antes do envio.
-- pessoas: [{ id, nome, equipe, cargo, situacao, manual, incluida?, email? }] na ordem do documento.
-- incluida: não está no efetivo; o e-mail digitado vale só para o DDS.
-- retiradas: ids de quem foi tirado da lista. As duas servem de ponto de partida para o próximo DDS.
CREATE TABLE IF NOT EXISTS dds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assunto TEXT NOT NULL,
  mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ano INTEGER NOT NULL,
  pessoas JSONB NOT NULL DEFAULT '[]'::jsonb,
  retiradas JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dds_ano_mes ON dds (ano, mes);

ALTER TABLE autentique_envios DROP CONSTRAINT IF EXISTS autentique_envios_tipo_valido;
ALTER TABLE autentique_envios ADD CONSTRAINT autentique_envios_tipo_valido CHECK (tipo IN ('ptrba', 'lro', 'troca', 'tpepr', 'taf', 'posicionamento', 'temporesposta', 'bona', 'dds'));
