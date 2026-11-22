import { Outlet } from '@tanstack/react-router';
import { Toaster } from 'sonner';
import { AppHeader } from '@/components/layout/AppHeader';

export function RootLayout() {
  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-neutral-100 text-neutral-900">
      <AppHeader />
      <main className="flex flex-1 min-h-0 overflow-hidden">
        <Outlet />
      </main>
      <Toaster position="bottom-center" richColors />
    </div>
  );
}
