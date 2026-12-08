import { useEffect, useMemo, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Clock, LogIn, LogOut, MessageCircle, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import apiClient from '../services/apiClient';
import { API_ENDPOINTS } from '../config/apiConfig';
import { fetchAuditEvents, type AuditEvent } from '../services/auditService';
import { buttonClass, HeroBanner, PageHeader, PageShell, Panel, StatusBadge } from '../components/ui';
import { EmptyState } from '../components/states';
import { OccupancyChart, ReservationChart } from '../components/charts';
import { fechaCL, reservationStatusLabel, reservationStatusTone } from '../lib/presentation';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export interface MonthlyReservationPoint {
  monthKey: string;
  label: string;
  count: number;
  percentage: number;
}

export interface DashboardReservation {
  id?: number | string;
  code?: string;
  guestId?: string;
  guestName?: string;
  unitId?: number | string;
  alojamientoId?: number | string;
  unit?: { id?: number | string; unitId?: number | string; name?: string };
  unitName?: string;
  status?: string;
  estado?: string;
  startDate?: string;
  checkInDate?: string;
  endDate?: string;
  checkOutDate?: string;
}

export interface DashboardUnit {
  id?: number | string;
  unitId?: number | string;
  name?: string;
}

export interface DashboardMetrics {
  activeStays: number;
  approvalPending: number;
  arrivalsToday: number;
  departuresToday: number;
  checkInsThisMonth: number;
}

/* ------------------------------------------------------------------ */
/* Helpers de presentación / normalización                            */
/* ------------------------------------------------------------------ */

export const normalizeStatus = (status?: string) =>
  status ? status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() : '';

export const getDateKey = (value?: string) => {
  if (!value) return null;
  const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
  if (!dateOnly) return null;
  const parsedDate = new Date(`${dateOnly}T00:00:00Z`);
  return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateOnly ? null : dateOnly;
};

export const getReservationTimestamp = (value?: string) => {
  if (!value) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const localizedDateTime = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : localizedDateTime
      ? new Date(
          Number(localizedDateTime[3]),
          Number(localizedDateTime[2]) - 1,
          Number(localizedDateTime[1]),
          Number(localizedDateTime[4] ?? 0),
          Number(localizedDateTime[5] ?? 0),
        )
      : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

export const formatReservationDate = (value?: string) => {
  const timestamp = getReservationTimestamp(value);
  if (timestamp === null) return 'Fecha no disponible';
  const hasTime = Boolean(value && /(?:T|\s)\d{2}:\d{2}/.test(value));
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(timestamp));
};

export const formatActivityDate = (value?: string) => {
  const timestamp = getReservationTimestamp(value);
  if (timestamp === null) return value || 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
};

export const getReservationRecords = (data: unknown): DashboardReservation[] => {
  if (Array.isArray(data)) return data as DashboardReservation[];
  if (data && typeof data === 'object' && 'content' in data && Array.isArray((data as { content?: unknown }).content)) {
    return (data as { content: DashboardReservation[] }).content;
  }
  return [];
};

export const getCatalogRecords = (data: unknown): DashboardUnit[] => {
  if (Array.isArray(data)) return data as DashboardUnit[];
  if (data && typeof data === 'object' && 'content' in data && Array.isArray((data as { content?: unknown }).content)) {
    return (data as { content: DashboardUnit[] }).content;
  }
  return [];
};

export const getTodayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const getCurrentMonthLabel = () => {
  const label = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date());
  return `${label.charAt(0).toLocaleUpperCase('es-CL')}${label.slice(1)}`;
};

export const scheduledReservationStatuses = new Set(['CONFIRMADA', 'CHECKIN_PENDIENTE']);

/* ------------------------------------------------------------------ */
/* Hook de datos del dashboard                                         */
/* ------------------------------------------------------------------ */

/** Carga y deriva todos los datos que consumen los paneles del dashboard. */
export function useDashboardData() {
  const { fullName, isAdmin, isRecepcionista, isHuesped } = useAuth();
  const [reservations, setReservations] = useState<DashboardReservation[]>([]);
  const [units, setUnits] = useState<DashboardUnit[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditEvent[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(true);
  const [reservationsError, setReservationsError] = useState(false);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchDashboardData = async () => {
      const canFetchReservations = isAdmin || isRecepcionista || isHuesped;
      const reservationsRequest = canFetchReservations
        ? apiClient.get<unknown>(API_ENDPOINTS.reservations.list)
          .then((response) => {
            if (isMounted) setReservations(getReservationRecords(response.data));
          })
          .catch((error: unknown) => {
            console.error('Error al cargar reservas para el dashboard:', error);
            if (isMounted) {
              setReservations([]);
              setReservationsError(true);
            }
          })
          .finally(() => {
            if (isMounted) setReservationsLoading(false);
          })
        : Promise.resolve()
            .then(() => {
              if (isMounted) setReservationsLoading(false);
            });

      const catalogRequest = apiClient.get<unknown>(API_ENDPOINTS.catalog.list)
        .then((response) => {
          if (isMounted) setUnits(getCatalogRecords(response.data));
        })
        .catch((error: unknown) => {
          console.error('Error al cargar alojamientos para el dashboard:', error);
          if (isMounted) setUnits([]);
        });

      const activityRequest = isAdmin || isRecepcionista
        ? fetchAuditEvents()
            .then((activity) => {
              if (isMounted) {
                activity.sort(
                  (a, b) =>
                    (getReservationTimestamp(b.timestamp) ?? -Infinity) - (getReservationTimestamp(a.timestamp) ?? -Infinity),
                );
                setRecentActivity(activity.slice(0, 8));
              }
            })
            .catch((error: unknown) => {
              console.error('Error al cargar actividad reciente:', error);
              if (isMounted) setRecentActivity([]);
            })
            .finally(() => {
              if (isMounted) setActivityLoading(false);
            })
        : Promise.resolve()
            .then(() => {
              if (isMounted) setActivityLoading(false);
            });

      await Promise.all([reservationsRequest, catalogRequest, activityRequest]);
    };
    fetchDashboardData();
    return () => {
      isMounted = false;
    };
  }, [isAdmin, isRecepcionista, isHuesped]);

  const monthlyReservations = useMemo<MonthlyReservationPoint[]>(() => {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const monthKey = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`;
      return {
        monthKey,
        label: new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(monthDate).replace('.', ''),
        count: 0,
        percentage: 0,
      };
    });
    const monthByKey = new Map(months.map((month) => [month.monthKey, month]));
    reservations.forEach((reservation) => {
      if (normalizeStatus(reservation.status ?? reservation.estado) === 'CANCELADA') return;
      const checkInDate = getDateKey(reservation.startDate ?? reservation.checkInDate);
      if (!checkInDate) return;
      const month = monthByKey.get(checkInDate.slice(0, 7));
      if (month) month.count += 1;
    });
    const total = months.reduce((sum, month) => sum + month.count, 0);
    months.forEach((month) => {
      month.percentage = total ? Math.round((month.count / total) * 100) : 0;
    });
    return months;
  }, [reservations]);

  const upcomingReservations = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return reservations
      .filter((reservation) => scheduledReservationStatuses.has(normalizeStatus(reservation.status ?? reservation.estado)))
      .map((reservation) => ({
        ...reservation,
        checkInTimestamp: getReservationTimestamp(reservation.startDate ?? reservation.checkInDate),
      }))
      .filter((reservation) => reservation.checkInTimestamp !== null && reservation.checkInTimestamp! >= today.getTime())
      .sort((a, b) => (a.checkInTimestamp ?? 0) - (b.checkInTimestamp ?? 0))
      .slice(0, 8);
  }, [reservations]);
  const nextGuestReservation = upcomingReservations[0];

  const metrics = useMemo<DashboardMetrics>(() => {
    const todayKey = getTodayKey();
    const monthKey = todayKey.slice(0, 7);
    let activeStays = 0;
    let approvalPending = 0;
    let arrivalsToday = 0;
    let departuresToday = 0;
    let checkInsThisMonth = 0;
    reservations.forEach((reservation) => {
      const status = normalizeStatus(reservation.status ?? reservation.estado);
      const startKey = getDateKey(reservation.startDate ?? reservation.checkInDate);
      const endKey = getDateKey(reservation.endDate ?? reservation.checkOutDate);
      if (status === 'EN_ESTADIA') activeStays += 1;
      if (status === 'CREADA') approvalPending += 1;
      if (status !== 'CANCELADA' && startKey?.startsWith(monthKey)) checkInsThisMonth += 1;
      if (startKey === todayKey && scheduledReservationStatuses.has(status)) arrivalsToday += 1;
      if (endKey === todayKey && status === 'EN_ESTADIA') departuresToday += 1;
    });
    return { activeStays, approvalPending, arrivalsToday, departuresToday, checkInsThisMonth };
  }, [reservations]);

  const arrivalsTodayList = useMemo(() => {
    const todayKey = getTodayKey();
    return reservations
      .filter(
        (r) =>
          getDateKey(r.startDate ?? r.checkInDate) === todayKey &&
          scheduledReservationStatuses.has(normalizeStatus(r.status ?? r.estado)),
      )
      .sort((a, b) => (getReservationTimestamp(a.startDate ?? a.checkInDate) ?? 0) - (getReservationTimestamp(b.startDate ?? b.checkInDate) ?? 0));
  }, [reservations]);

  const departuresTodayList = useMemo(() => {
    const todayKey = getTodayKey();
    return reservations.filter(
      (r) => getDateKey(r.endDate ?? r.checkOutDate) === todayKey && normalizeStatus(r.status ?? r.estado) === 'EN_ESTADIA',
    );
  }, [reservations]);

  const guestReservationList = useMemo(() => {
    return reservations
      .map((r) => ({ ...r, startTimestamp: getReservationTimestamp(r.startDate ?? r.checkInDate) }))
      .sort((a, b) => (b.startTimestamp ?? -Infinity) - (a.startTimestamp ?? -Infinity))
      .slice(0, 6);
  }, [reservations]);

  const occupancyPercentage = useMemo(
    () => (units.length > 0 ? Math.round((metrics.activeStays / units.length) * 100) : 0),
    [units, metrics],
  );
  const getUnitName = (reservation: DashboardReservation) => {
    const unitId = reservation.unitId ?? reservation.alojamientoId ?? reservation.unit?.unitId ?? reservation.unit?.id;
    const catalogUnit = units.find((unit) => String(unit.unitId ?? unit.id) === String(unitId ?? ''));
    return (
      reservation.unitName ||
      reservation.unit?.name ||
      catalogUnit?.name ||
      (unitId !== undefined ? `Unidad #${unitId}` : 'Alojamiento no informado')
    );
  };
  const firstName = fullName.split(' ')[0] || 'equipo';
  const chartData = monthlyReservations.map((month) => ({ label: month.label, count: month.count }));

  return {
    reservations,
    units,
    recentActivity,
    reservationsLoading,
    reservationsError,
    activityLoading,
    activityError,
    metrics,
    upcomingReservations,
    nextGuestReservation,
    arrivalsTodayList,
    departuresTodayList,
    guestReservationList,
    monthlyReservations,
    occupancyPercentage,
    getUnitName,
    firstName,
    chartData,
    getCurrentMonthLabel,
  };
}

export type DashboardData = ReturnType<typeof useDashboardData>;

/* ------------------------------------------------------------------ */
/* Componentes compartidos de panel                                   */
/* ------------------------------------------------------------------ */

export function StatusChip({ status }: { status?: string }) {
  return <StatusBadge tone={reservationStatusTone(status)}>{reservationStatusLabel(status).toUpperCase()}</StatusBadge>;
}

export function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <article className="animate-rise rounded-xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex justify-between gap-2">
        <p className="text-xs text-muted-foreground">{label}</p>
        <Icon className="size-4 text-copper" />
      </div>
      <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
    </article>
  );
}

export function PanelAction({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-xs font-semibold text-primary hover:underline">
      {children}
    </Link>
  );
}

export function ReservationList({
  reservations,
  limit,
  emptyTitle,
  emptyMessage,
  getUnitName,
  note,
}: {
  reservations: DashboardReservation[];
  limit?: number;
  emptyTitle: string;
  emptyMessage: string;
  getUnitName: (reservation: DashboardReservation) => string;
  note?: (reservation: DashboardReservation) => string | undefined;
}) {
  if (reservations.length === 0) {
    return <EmptyState title={emptyTitle} message={emptyMessage} />;
  }
  return (
    <ul className="divide-y divide-border">
      {reservations.slice(0, limit).map((reservation, index) => (
        <li key={reservation.id ?? reservation.code ?? `row-${index}`} className="flex items-center justify-between gap-3 px-5 py-3.5">
          <div className="min-w-0">
            <p className="truncate font-semibold">{reservation.guestName ?? reservation.guestId ?? '—'}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {reservation.code ? `${reservation.code} · ` : ''}
              {getUnitName(reservation)}
              {note?.(reservation) ? ` · ${note(reservation)}` : ''}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs font-medium text-muted-foreground">
              {formatReservationDate(reservation.startDate ?? reservation.checkInDate)}
            </p>
            <div className="mt-1">
              <StatusChip status={reservation.status ?? reservation.estado} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ActivityFeed({
  loading,
  error,
  events,
  linkTo,
}: {
  loading: boolean;
  error: boolean;
  events: AuditEvent[];
  linkTo?: string;
}) {
  return (
    <Panel
      title="Actividad reciente"
      subtitle="Últimos eventos, del más reciente al más antiguo"
      action={linkTo ? <PanelAction to={linkTo}>Ver auditoría</PanelAction> : undefined}
    >
      {loading ? (
        <div className="space-y-3 p-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Sin actividad disponible" message="No se pudo cargar la actividad reciente." />
      ) : events.length === 0 ? (
        <EmptyState title="Todo está en calma" message="No hay actividad reciente registrada." />
      ) : (
        <ul className="divide-y divide-border">
          {events.map((activity, index) => (
            <li key={activity.id || `${activity.timestamp}-${index}`} className="flex items-start gap-3 px-5 py-3.5">
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{activity.user || '—'}</span>
                  {activity.action && ` · ${activity.action}`}
                  {activity.reservationId && (
                    <span className="font-mono font-semibold text-muted-foreground"> · {activity.reservationId}</span>
                  )}
                </p>
                {activity.details && <p className="mt-0.5 truncate text-xs text-muted-foreground">{activity.details}</p>}
                <p className="mt-0.5 text-[10px] text-muted-foreground">{formatActivityDate(activity.timestamp)}</p>
              </div>
              {activity.status && <StatusChip status={activity.status} />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Panel administrador                                                 */
/* ------------------------------------------------------------------ */

const skeleton = (rows: number) => (
  <div className="space-y-3 p-5">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />
    ))}
  </div>
);

const loadError = <EmptyState title="No pudimos cargar las reservas" message="Revisa la conexión con el servicio." />;

/** Panel administrador: consolidado general y rendimiento operacional. */
export function AdminDashboard({ data }: { data: DashboardData }) {
  const {
    firstName,
    metrics,
    units,
    getCurrentMonthLabel,
    chartData,
    reservationsLoading,
    reservationsError,
    upcomingReservations,
    getUnitName,
    activityLoading,
    activityError,
    recentActivity,
  } = data;

  return (
    <PageShell>
      <PageHeader
        eyebrow="Vista administrador"
        title={`Buenos días, ${firstName}`}
        subtitle={`${getCurrentMonthLabel()} · Consolidado general y rendimiento operacional de AndesStay.`}
        actions={<Link to="/reports" className={buttonClass('outline')}>Ver reportería <ArrowRight className="size-4" /></Link>}
      />
      <section aria-label="Resumen operativo" className="relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in stagger-1">
        <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white">
          <path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" />
        </svg>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
          <div>
            <p className="text-xs tracking-wider text-slate-300 uppercase">Resumen operativo</p>
            <p className="mt-1 text-4xl sm:text-5xl leading-none font-semibold tabular-nums">{metrics.arrivalsToday}</p>
            <p className="mt-3 text-sm text-slate-300">llegadas hoy · check-ins programados</p>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Salidas hoy</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.departuresToday}</p>
              <p className="mt-0.5 text-sm text-slate-300">pendientes de check-out</p>
            </div>
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Pendientes</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.approvalPending}</p>
              <p className="mt-0.5 text-sm text-slate-300">por confirmar</p>
            </div>
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Check-ins del mes</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.checkInsThisMonth}</p>
              <p className="mt-0.5 text-sm text-slate-300">{getCurrentMonthLabel()}</p>
            </div>
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">En estadía</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.activeStays}</p>
              <p className="mt-0.5 text-sm text-slate-300">ahora mismo</p>
            </div>
          </div>
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Reservas por mes" subtitle="Check-in de reservas no canceladas · últimos 6 meses">
          {reservationsLoading ? (
            <div className="h-64 animate-pulse rounded-b-xl bg-muted/60" />
          ) : (
            <ReservationChart data={chartData} />
          )}
        </Panel>
        <Panel title="Próximas reservas" subtitle="Ordenadas por fecha de check-in" action={<PanelAction to="/reservations">Ver todas</PanelAction>}>
          {reservationsLoading ? skeleton(4) : reservationsError ? loadError : (
            <ReservationList
              reservations={upcomingReservations}
              limit={4}
              emptyTitle="Sin próximas reservas"
              emptyMessage="No hay próximas reservas confirmadas."
              getUnitName={getUnitName}
            />
          )}
        </Panel>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Ocupación de la red" subtitle={`${metrics.activeStays} ocupadas · ${Math.max(units.length - metrics.activeStays, 0)} disponibles`}>
          <OccupancyChart occupied={metrics.activeStays} total={units.length} />
        </Panel>
        <ActivityFeed loading={activityLoading} error={activityError} events={recentActivity.slice(0, 5)} linkTo="/audit" />
      </div>
    </PageShell>
  );
}

/** Panel de recepción: llegadas, salidas y próximas reservas del día. */
export function ReceptionDashboard({ data }: { data: DashboardData }) {
  const {
    fullName,
    metrics,
    getCurrentMonthLabel,
    reservationsLoading,
    reservationsError,
    arrivalsTodayList,
    departuresTodayList,
    upcomingReservations,
    getUnitName,
    activityLoading,
    activityError,
    recentActivity,
  } = data;

  return (
    <PageShell>
      <PageHeader
        eyebrow="Vista recepción"
        title={`Panel de control — ${fullName || 'Recepción'}`}
        subtitle="Llegadas, salidas y reservas del día."
        actions={<Link to="/reservations" className={buttonClass('outline')}>Gestionar reservas <ArrowRight className="size-4" /></Link>}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Llegadas hoy" value={metrics.arrivalsToday} hint="check-ins programados" icon={LogIn} />
        <MetricCard label="Salidas hoy" value={metrics.departuresToday} hint="pendientes de check-out" icon={LogOut} />
        <MetricCard label="En estadía" value={metrics.activeStays} hint="huéspedes alojados" icon={Users} />
        <MetricCard label="Por confirmar" value={metrics.approvalPending} hint="esperando aprobación" icon={Clock} />
      </div>
      <HeroBanner
        label="Operación del día"
        value={metrics.arrivalsToday}
        caption={`Llegadas programadas para hoy · ${getCurrentMonthLabel()}`}
        stats={[
          { label: 'Salidas hoy', value: metrics.departuresToday, hint: 'pendientes de check-out' },
          { label: 'En estadía', value: metrics.activeStays, hint: 'huéspedes alojados' },
          { label: 'Por confirmar', value: metrics.approvalPending, hint: 'esperando aprobación' },
          { label: 'Check-ins mes', value: metrics.checkInsThisMonth, hint: 'en el mes actual' },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Llegadas de hoy" subtitle="Reservas confirmadas con check-in programado para hoy">
          {reservationsLoading ? skeleton(3) : reservationsError ? loadError : (
            <ReservationList
              reservations={arrivalsTodayList}
              emptyTitle="Sin llegadas para hoy"
              emptyMessage="No hay llegadas programadas para hoy."
              getUnitName={getUnitName}
              note={(r) => `Hasta ${formatReservationDate(r.endDate ?? r.checkOutDate)}`}
            />
          )}
        </Panel>
        <Panel title="Salidas de hoy" subtitle="Huéspedes en estadía cuyo check-out es hoy">
          {reservationsLoading ? skeleton(3) : reservationsError ? loadError : (
            <ReservationList
              reservations={departuresTodayList}
              emptyTitle="Sin salidas para hoy"
              emptyMessage="No hay salidas programadas para hoy."
              getUnitName={getUnitName}
              note={(r) => `Desde ${formatReservationDate(r.startDate ?? r.checkInDate)}`}
            />
          )}
        </Panel>
      </div>
      <Panel title="Próximas llegadas" subtitle="Reservas confirmadas ordenadas por fecha de check-in" action={<PanelAction to="/reservations">Gestionar reservas</PanelAction>}>
        {reservationsLoading ? skeleton(4) : reservationsError ? loadError : (
          <ReservationList
            reservations={upcomingReservations}
            emptyTitle="Sin próximas llegadas"
            emptyMessage="No hay próximas llegadas registradas."
            getUnitName={getUnitName}
            note={(r) => `Check-in ${formatReservationDate(r.startDate ?? r.checkInDate)}`}
          />
        )}
      </Panel>
      <ActivityFeed loading={activityLoading} error={activityError} events={recentActivity} />
    </PageShell>
  );
}

/** Panel de inicio para huéspedes: próximas estadías y soporte. */
export function GuestDashboard({ data }: { data: DashboardData }) {
  const {
    firstName,
    nextGuestReservation,
    upcomingReservations,
    reservations,
    guestReservationList,
    reservationsLoading,
    reservationsError,
    getUnitName,
  } = data;

  const activeStays = reservations.filter((r) => normalizeStatus(r.status ?? r.estado) === 'EN_ESTADIA').length;
  const checkout = nextGuestReservation ? fechaCL(nextGuestReservation.endDate ?? nextGuestReservation.checkOutDate) : '—';

  return (
    <PageShell>
      <PageHeader
        eyebrow="Panel de huésped"
        title={`Hola, ${firstName}`}
        subtitle="Revisa el estado de tus reservas y los detalles de tu próxima estadía."
        actions={<Link to="/reservations" className={buttonClass('outline')}>Gestionar reservas <ArrowRight className="size-4" /></Link>}
      />
      <HeroBanner
        label="Próxima estadía"
        value={nextGuestReservation ? reservationStatusLabel(nextGuestReservation.status ?? nextGuestReservation.estado) : '—'}
        caption={nextGuestReservation ? `${getUnitName(nextGuestReservation)} · Check-in ${formatReservationDate(nextGuestReservation.startDate ?? nextGuestReservation.checkInDate)}` : 'No tienes próximas reservas confirmadas.'}
        stats={[
          { label: 'Mis reservas', value: reservations.length, hint: 'registradas' },
          { label: 'Próximas', value: upcomingReservations.length, hint: 'confirmadas' },
          { label: 'En estadía', value: activeStays, hint: 'ahora' },
          { label: 'Check-out', value: checkout, hint: 'próxima salida' },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Mis reservas" value={reservations.length} hint="en tu historial" icon={CalendarCheck} />
        <MetricCard label="Próximas" value={upcomingReservations.length} hint="confirmadas" icon={Clock} />
        <MetricCard label="En estadía" value={activeStays} hint="ahora mismo" icon={LogIn} />
        <MetricCard label="Check-out" value={checkout} hint="próxima salida" icon={LogOut} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Mis reservas" subtitle="Tus reservas más recientes y su estado actual" action={<PanelAction to="/reservations">Gestionar</PanelAction>}>
          {reservationsLoading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />)}
            </div>
          ) : reservationsError ? (
            <EmptyState title="No pudimos cargar tus reservas" message="Revisa tu conexión e inténtalo nuevamente." />
          ) : (
            <ReservationList
              reservations={guestReservationList}
              limit={6}
              emptyTitle="Aún no tienes reservas"
              emptyMessage="Cuando reserves una unidad aparecerá aquí."
              getUnitName={getUnitName}
              note={(r) => `${formatReservationDate(r.startDate ?? r.checkInDate)} → ${formatReservationDate(r.endDate ?? r.checkOutDate)}`}
            />
          )}
        </Panel>
        <Panel title="Soporte al huésped" subtitle="¿Necesitas ayuda con tus fechas o equipaje?">
          <div className="p-5">
            <div className="grid size-11 place-items-center rounded-xl bg-accent text-primary">
              <MessageCircle className="size-5" />
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Nuestro equipo de recepción puede ayudarte por WhatsApp.</p>
            <a href="https://wa.me/56900000000" target="_blank" rel="noopener noreferrer" className={buttonClass('default', 'default', 'mt-4')}>
              Contactar recepción <ArrowRight className="size-4" />
            </a>
          </div>
        </Panel>
      </div>
    </PageShell>
  );
}

/* ------------------------------------------------------------------ */
/* Dispatcher                                                           */
/* ------------------------------------------------------------------ */

export default function Dashboard() {
  const { fullName, isAdmin, isRecepcionista, isHuesped, isAuditor } = useAuth();
  const data = useDashboardData();

  if (isHuesped && !isAdmin && !isRecepcionista) {
    return <GuestDashboard data={data} />;
  }

  if (isRecepcionista && !isAdmin) {
    return <ReceptionDashboard data={data} />;
  }

  if (isAdmin) {
    return <AdminDashboard data={data} />;
  }

  return (
    <PageShell>
      <PageHeader
        eyebrow="Panel de control"
        title={`Panel de control — ${fullName || 'Usuario'}`}
        subtitle={isAuditor ? 'Vista Auditor: acceso de solo lectura a la trazabilidad de reservas.' : 'Vista general: tu cuenta aún no tiene secciones operativas asignadas.'}
      />
      <Panel
        title={isAuditor ? 'Acceso de auditoría' : 'Sin secciones operativas asignadas'}
        subtitle={isAuditor ? 'Tu cuenta está habilitada para revisar la trazabilidad de las reservas.' : 'Contacta a un administrador para habilitar tus accesos.'}
      >
        <div className="p-5">
          {isAuditor ? (
            <Link to="/audit" className={buttonClass()}>Ir a Auditoría <ArrowRight className="size-4" /></Link>
          ) : (
            <p className="text-sm text-muted-foreground">Tu cuenta no tiene un rol operativo asignado todavía.</p>
          )}
        </div>
      </Panel>
    </PageShell>
  );
}
