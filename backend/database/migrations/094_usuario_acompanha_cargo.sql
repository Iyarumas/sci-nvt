-- A permissao do usuario (usuarios.role) era gravada so ao vincular a conta e ficava parada quando o
-- cargo mudava no cadastro (ex.: BA-LR promovido a BA-CE continuava "Lider de Resgate").
-- Agora ela acompanha o cargo. Administrador mantem o acesso: so a funcao de base (previous_role) muda.
-- Desenvolvedor, comunicante e sem_funcao nao sao alterados.
CREATE OR REPLACE FUNCTION papel_do_cargo(p_cargo TEXT) RETURNS TEXT AS $$
  SELECT CASE p_cargo
    WHEN 'GS' THEN 'gerente'
    WHEN 'BA-CE' THEN 'chefe'
    WHEN 'BA-LR' THEN 'lider'
    ELSE 'bombeiro'
  END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION sincronizar_papel_usuario() RETURNS TRIGGER AS $$
BEGIN
  UPDATE usuarios SET role = papel_do_cargo(NEW.cargo), updated_at = now()
   WHERE person_type = 'bombeiro' AND person_id = NEW.id::text
     AND role IN ('gerente', 'chefe', 'lider', 'bombeiro');

  UPDATE usuarios SET previous_role = papel_do_cargo(NEW.cargo), updated_at = now()
   WHERE person_type = 'bombeiro' AND person_id = NEW.id::text
     AND role = 'admin' AND previous_role IN ('gerente', 'chefe', 'lider', 'bombeiro');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS bombeiros_sincroniza_papel_usuario ON bombeiros;
CREATE TRIGGER bombeiros_sincroniza_papel_usuario
  AFTER UPDATE OF cargo ON bombeiros
  FOR EACH ROW WHEN (OLD.cargo IS DISTINCT FROM NEW.cargo)
  EXECUTE FUNCTION sincronizar_papel_usuario();

-- Corrige quem ja estava desatualizado. Contas "gerente" nao sao rebaixadas aqui.
UPDATE usuarios u SET role = papel_do_cargo(b.cargo), updated_at = now()
  FROM bombeiros b
 WHERE u.person_type = 'bombeiro' AND u.person_id = b.id::text
   AND u.role IN ('chefe', 'lider', 'bombeiro')
   AND u.role IS DISTINCT FROM papel_do_cargo(b.cargo);
