'use client';

import { usePathname } from 'next/navigation';
import { useUnit } from 'effector-react';
import { useUserAccess } from '@/models/user';
import { $isAuth } from '@/shared/config/store';
import { SupportPanel } from '@/widgets/SupportPanel/ui/SupportPanel';

const hiddenPaths = new Set(['/login', '/register', '/reset-password', '/invite']);

export function SupportPanelHost() {
  const pathname = usePathname();
  const isAuth = useUnit($isAuth);
  const hidden =
    pathname === '/admin' ||
    pathname?.startsWith('/admin/') ||
    pathname?.startsWith('/auth/') ||
    Boolean(pathname && hiddenPaths.has(pathname));
  const { data: access } = useUserAccess({ enabled: isAuth && !hidden });

  if (hidden) return null;

  return <SupportPanel betaActive={Boolean(access?.beta?.active)} />;
}
