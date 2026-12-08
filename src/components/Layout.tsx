import { useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { CalendarDays, ChartNoAxesCombined, ChevronLeft, ChevronRight, ClipboardList, LayoutDashboard, LogOut, Menu, Mountain, X } from 'lucide-react';
import { useMsal } from '@azure/msal-react';
import { useAuth } from '../context/AuthContext';
import { cn } from '../lib/utils';
import { Button } from './ui';

export type NavItem = {
  to: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
};

export const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Resumen', description: 'Consolidado general y operación del día', icon: LayoutDashboard },
  { to: '/reservations', label: 'Reservas', description: 'Gestión y seguimiento de reservas', icon: CalendarDays },
  { to: '/catalog', label: 'Catálogo', description: 'Unidades, disponibilidad y tarifas', icon: Mountain },
  { to: '/reports', label: 'Reportes', description: 'Indicadores y analítica de la operación', icon: ChartNoAxesCombined },
  { to: '/audit', label: 'Auditoría', description: 'Trazabilidad cronológica de eventos', icon: ClipboardList },
];

/** Ítems de navegación visibles según el rol del usuario. */
export function useVisibleNav() {
  const { isAdmin, isRecepcionista, isHuesped, isAuditor } = useAuth();
  return useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.to === '/reservations') return !isAuditor;
        if (item.to === '/catalog') return isAdmin || isRecepcionista || isHuesped;
        if (item.to === '/reports') return isAdmin;
        if (item.to === '/audit') return isAdmin || isAuditor;
        return true;
      }),
    [isAdmin, isRecepcionista, isHuesped, isAuditor],
  );
}

/** Navegación lateral de AndesStay (marca, enlaces y perfil). */
function Sidebar({ mini, onNavigate }: { mini: boolean; onNavigate?: () => void }) {
  const { instance } = useMsal();
  const { fullName, initials, primaryRole } = useAuth();
  const navItems = useVisibleNav();

  const handleLogout = () => {
    void instance.logoutRedirect({ postLogoutRedirectUri: '/login' }).catch(console.error);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <NavLink
        to="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-3 px-3 py-6 text-xl font-bold text-white"
        aria-label="AndesStay · Ir al resumen"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky/15 text-sky-soft">
          <Mountain className="size-6" />
        </span>
        {!mini && (
          <span className="min-w-0">
            AndesStay
            <span className="mt-1 block text-[10px] font-medium uppercase tracking-wide text-white/60">
              Hospitalidad, conectada
            </span>
          </span>
        )}
      </NavLink>

      {!mini && <p className="eyebrow px-4 pb-3 pt-4 text-hero-muted">Espacio de trabajo</p>}

      <nav aria-label="Navegación principal" className="space-y-1.5">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            title={mini ? item.label : undefined}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                'text-white/80 hover:bg-sidebar-accent/60 hover:text-white',
                isActive && 'bg-sidebar-accent text-white shadow-sm',
                mini && 'justify-center px-0',
              )
            }
          >
            <item.icon className="size-5 shrink-0" />
            {!mini && <span>{item.label}</span>}
            {mini && <span className="sr-only">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3 border-t border-sidebar-border pt-5">
        <div className={cn('flex items-center gap-3 px-3', mini && 'justify-center px-0')}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky/20 text-sm font-semibold text-white">
            {initials}
          </span>
          {!mini && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{fullName || 'Usuario'}</p>
              <p className="truncate text-xs text-white/60">{primaryRole}</p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-sidebar-accent/60 hover:text-white',
            mini && 'justify-center px-0',
          )}
          title="Cerrar sesión"
        >
          <LogOut className="size-4 shrink-0" />
          {!mini && 'Cerrar sesión'}
        </button>
      </div>
    </div>
  );
}

/** Barra superior sticky con la sección actual y el acceso a la cuenta. */
function Topbar({ collapsed, currentLabel, onToggleCollapse, onOpenMobile }: { collapsed: boolean; currentLabel: string; onToggleCollapse: () => void; onOpenMobile: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
      <div className="flex min-h-20 items-center gap-2 px-4 sm:gap-3 sm:px-8">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menú" onClick={onOpenMobile}>
          <Menu className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
        </Button>

        <div className="min-w-0 flex-1 text-sm">
          <span className="hidden text-muted-foreground sm:inline">
            Espacio de trabajo <span className="mx-2 text-border">/</span>
          </span>
          <span className="font-semibold">{currentLabel}</span>
        </div>
      </div>
    </header>
  );
}

/** Cajón de navegación para móvil. */
function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <button type="button" aria-label="Cerrar menú" className="absolute inset-0 bg-overlay" onClick={onClose} />
      <aside className="app-navigation absolute inset-y-0 left-0 flex w-72 flex-col border-r border-sidebar-border px-3 pb-6 shadow-hero">
        <div className="flex items-center justify-between px-2 pt-3">
          <span className="eyebrow text-hero-muted">Menú AndesStay</span>
          <Button variant="ghost" size="icon" aria-label="Cerrar menú" onClick={onClose}>
            <X className="size-5" />
          </Button>
        </div>
        <Sidebar mini={false} onNavigate={onClose} />
      </aside>
    </div>
  );
}

/** Estructura principal: sidebar de escritorio, topbar sticky y contenido. */
function AppLayout() {
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const current = NAV_ITEMS.find((item) => location.pathname.startsWith(item.to));
  const currentLabel = current?.label ?? 'AndesStay';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:p-4 focus:shadow-card"
      >
        Saltar al contenido
      </a>

      <aside
        className={cn(
          'app-navigation fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar px-3 pb-6 lg:flex',
          collapsed ? 'w-20' : 'w-64',
        )}
      >
        <Sidebar mini={collapsed} />
      </aside>

      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-20' : 'lg:pl-64')}>
        <Topbar
          collapsed={collapsed}
          currentLabel={currentLabel}
          onToggleCollapse={() => setCollapsed((value) => !value)}
          onOpenMobile={() => setMobileOpen(true)}
        />

        <main id="contenido" className="min-w-0">
          <Outlet />
        </main>
      </div>

      <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </div>
  );
}

export default function Layout() {
  return <AppLayout />;
}
