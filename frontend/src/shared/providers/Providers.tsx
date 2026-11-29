'use client';

import { type ReactNode } from 'react';
import { QueryProvider } from './QueryProvider';
import { AuthProvider } from './AuthProvider';
import { ThemeProvider } from './ThemeProvider';
import { SupportPanelHost } from './SupportPanelHost';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryProvider>
        <AuthProvider>
          {children}
          <SupportPanelHost />
        </AuthProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
