import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { acessoDds } from '../services/permissoesService';

/** null enquanto pergunta ao servidor. O desenvolvedor sempre pode; os outros, só se ele liberou. */
export function useAcessoDds(): boolean | null {
  const { user } = useAuth();
  const username = user?.username;
  const role = user?.role;
  const [resposta, setResposta] = useState<{ username: string; pode: boolean } | null>(null);
  useEffect(() => {
    if (!username || role === 'desenvolvedor') return;
    let ativo = true;
    acessoDds()
      .then(({ pode }) => { if (ativo) setResposta({ username, pode }); })
      .catch(() => { if (ativo) setResposta({ username, pode: false }); });
    return () => { ativo = false; };
  }, [username, role]);
  if (!username) return false;
  if (role === 'desenvolvedor') return true;
  // Trocou de usuário na mesma aba: a resposta do anterior não vale.
  return resposta?.username === username ? resposta.pode : null;
}
