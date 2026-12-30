import type { LucideIcon } from 'lucide-react';

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  path?: string;
  description?: string;
  children?: MenuItem[];
  adminOnly?: boolean;
  developerOnly?: boolean;
  /** Só o desenvolvedor e quem ele liberou no DDS. */
  ddsOnly?: boolean;
  adminOrGsOnly?: boolean;
  arquivoOnly?: boolean;
  certificacoesOnly?: boolean;
  relatoriosOnly?: boolean;
  ptrBaRelatoriosOnly?: boolean;
}
