-- A correcao da 094 atualizou so quem tinha a funcao em role. Nas contas de administrador a funcao do
-- cargo fica em previous_role (a segunda etiqueta da tela Usuarios) e continuou a antiga.
-- O acesso de administrador nao muda. Funcao de base "gerente" nao e rebaixada, como na 094.
UPDATE usuarios u SET previous_role = papel_do_cargo(b.cargo), updated_at = now()
  FROM bombeiros b
 WHERE u.person_type = 'bombeiro' AND u.person_id = b.id::text
   AND u.role = 'admin'
   AND u.previous_role IN ('chefe', 'lider', 'bombeiro')
   AND u.previous_role IS DISTINCT FROM papel_do_cargo(b.cargo);
