-- O desligamento de um chefe da Charlie foi salvo sem data pelo formulario antigo e ele acabou excluido
-- para sair da escala. Volta ao cadastro como inativo, com o mesmo id de antes (o historico continua
-- ligado a ele), sem dados pessoais e sem usuario.
-- O repositorio e publico: quem e vem so da auditoria (comparada por md5) e o nome completo vem das
-- ferias ou da escala mensal do proprio banco. A matricula fica em branco para preencher no cadastro.
-- A data do desligamento e a da exclusao. Nos bancos sem essa exclusao nao faz nada.
INSERT INTO bombeiros (
  id, matricula, nome_completo, nome_guerra, email, data_nascimento, idade, data_admissao,
  cargo, equipe, turno, tipo_sanguineo, cpf, sexo, curso_chefe_equipe, data_desligamento
)
SELECT a.registro_id::uuid, '',
       coalesce(
         (SELECT f.funcionario_nome FROM ferias f
           WHERE f.funcionario_id::text = a.registro_id AND f.funcionario_nome <> '' LIMIT 1),
         (SELECT p->>'nome' FROM escalas_mensais_config c, jsonb_array_elements(c.pessoas) p
           WHERE p->>'id' = a.registro_id AND p->>'nome' <> '' LIMIT 1),
         a.identificacao
       ),
       a.identificacao, '', '', 0, '',
       'BA-CE', 'Charlie', 'Diurno', '', '', 'M', true,
       to_char(a.created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')
  FROM auditoria_exclusoes a
 WHERE a.tabela = 'bombeiros' AND md5(lower(trim(a.identificacao))) = '591833c2399fa0ca9db252e8348e7cc5'
   AND NOT EXISTS (
     SELECT 1 FROM bombeiros b
      WHERE b.id::text = a.registro_id OR lower(trim(b.nome_guerra)) = lower(trim(a.identificacao))
   )
 ORDER BY a.created_at DESC
 LIMIT 1;
