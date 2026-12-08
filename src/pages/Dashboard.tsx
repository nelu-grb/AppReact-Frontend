import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../services/apiClient';
import { API_ENDPOINTS } from '../config/apiConfig';
import { fetchAuditEvents, type AuditEvent } from '../services/auditService';

interface MonthlyReservationPoint { monthKey: string; label: string; count: number; percentage: number; }
interface DashboardReservation { id?: number | string; code?: string; guestId?: string; guestName?: string; unitId?: number | string; alojamientoId?: number | string; unit?: { id?: number | string; unitId?: number | string; name?: string }; unitName?: string; status?: string; estado?: string; startDate?: string; checkInDate?: string; endDate?: string; checkOutDate?: string; }
interface DashboardUnit { id?: number | string; unitId?: number | string; name?: string; }

const normalizeStatus = (status?: string) => status ? status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() : '';
const getDateKey = (value?: string) => {
  if (!value) return null;
  const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
  if (!dateOnly) return null;
  const parsedDate = new Date(`${dateOnly}T00:00:00Z`);
  return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateOnly ? null : dateOnly;
};
const getReservationTimestamp = (value?: string) => {
  if (!value) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const localizedDateTime = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?$/.exec(value);
  const date = dateOnly ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : localizedDateTime ? new Date(Number(localizedDateTime[3]), Number(localizedDateTime[2]) - 1, Number(localizedDateTime[1]), Number(localizedDateTime[4] ?? 0), Number(localizedDateTime[5] ?? 0))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};
const formatReservationDate = (value?: string) => {
  const timestamp = getReservationTimestamp(value);
  if (timestamp === null) return 'Fecha no disponible';
  const hasTime = Boolean(value && /(?:T|\s)\d{2}:\d{2}/.test(value));
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(new Date(timestamp));
};
const formatActivityDate = (value?: string) => {
  const timestamp = getReservationTimestamp(value);
  if (timestamp === null) return value || 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
};
const getReservationRecords = (data: unknown): DashboardReservation[] => {
  if (Array.isArray(data)) return data as DashboardReservation[];
  if (data && typeof data === 'object' && 'content' in data && Array.isArray((data as any).content)) return (data as any).content as DashboardReservation[];
  return [];
};
const getCatalogRecords = (data: unknown): DashboardUnit[] => {
  if (Array.isArray(data)) return data as DashboardUnit[];
  if (data && typeof data === 'object' && 'content' in data && Array.isArray((data as any).content)) return (data as any).content as DashboardUnit[];
  return [];
};
const getTodayKey = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const getCurrentMonthLabel = () => { const label = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date()); return `${label.charAt(0).toLocaleUpperCase('es-CL')}${label.slice(1)}`; };
const getStatusChipClass = (status?: string) => {
  switch (normalizeStatus(status)) {
    case 'CREADA': return 'bg-blue-50 text-blue-700';
    case 'CONFIRMADA': return 'bg-emerald-50 text-emerald-700';
    case 'CHECKIN_PENDIENTE': case 'EN_ESTADIA': return 'bg-amber-50 text-amber-700';
    case 'CHECKOUT': return 'bg-slate-100 text-slate-700';
    case 'CANCELADA': return 'bg-rose-50 text-rose-700';
    default: return 'bg-slate-100 text-slate-600';
  }
};
const getStatusLabel = (status?: string) => {
  switch (normalizeStatus(status)) {
    case 'CREADA': return 'CREADA';
    case 'CONFIRMADA': return 'CONFIRMADA';
    case 'CHECKIN_PENDIENTE': return 'CHECK-IN PENDIENTE';
    case 'EN_ESTADIA': return 'EN ESTADÍA';
    case 'CHECKOUT': return 'CHECK-OUT';
    case 'CANCELADA': return 'CANCELADA';
    default: return 'SIN ESTADO';
  }
};
const scheduledReservationStatuses = new Set(['CONFIRMADA', 'CHECKIN_PENDIENTE']);

function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>;
}
function StatusChip({ status }: { status?: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${getStatusChipClass(status)}`}>{getStatusLabel(status)}</span>;
}
function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return <div className="min-w-0"><p className="text-xs tracking-wider text-slate-300 uppercase">{label}</p><p className="mt-1 text-4xl font-semibold tabular-nums text-white">{value}</p><p className="mt-0.5 truncate text-sm text-slate-300">{hint}</p></div>;
}
function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden animate-fade-up">
      <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
        <div><h2 className="text-base font-semibold text-slate-900">{title}</h2>{subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ActivityFeed({ loading, error, events, linkTo }: { loading: boolean; error: boolean; events: AuditEvent[]; linkTo?: string }) {
  return (
    <Panel title="Actividad reciente" subtitle="Últimos eventos, del más reciente al más antiguo" action={linkTo ? <Link to={linkTo} className="text-xs font-semibold text-blue-600 hover:text-blue-700">Ver auditoría</Link> : undefined}>
      <div className="divide-y divide-slate-100">
        {loading ? (
          <div className="p-5 space-y-3 animate-pulse">{[1, 2, 3].map((i) => <div key={i} className="h-8 w-full rounded-md bg-slate-100" />)}</div>
        ) : error ? (
          <p className="py-10 text-center text-sm text-slate-400">No se pudo cargar la actividad reciente</p>
        ) : events.length > 0 ? (
          events.map((activity, index) => (
            <div key={activity.id || `${activity.timestamp}-${index}`} className="flex items-start gap-3 px-5 py-3.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-800"><span className="font-semibold text-slate-900">{activity.user || '—'}</span>{activity.action && ` · ${activity.action}`}{activity.reservationId && <> · <span className="font-mono font-semibold text-slate-600">{activity.reservationId}</span></>}</p>
                {activity.details && <p className="mt-0.5 text-xs text-slate-500 truncate">{activity.details}</p>}
                <p className="mt-0.5 text-[10px] text-slate-400">{formatActivityDate(activity.timestamp)}</p>
              </div>
              {activity.status && <StatusChip status={activity.status} />}
            </div>
          ))
        ) : (
          <p className="py-10 text-center text-sm text-slate-400">No hay actividad reciente registrada</p>
        )}
      </div>
    </Panel>
  );
}

export default function Dashboard() {
  const { fullName, isAdmin, isRecepcionista, isHuesped, isAuditor } = useAuth();
  const [reservations, setReservations] = useState<DashboardReservation[]>([]);
  const [units, setUnits] = useState<DashboardUnit[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditEvent[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(true);
  const [reservationsError, setReservationsError] = useState(false);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchDashboardData = async () => {
      const canFetchReservations = isAdmin || isRecepcionista || isHuesped;
      const reservationsRequest = canFetchReservations
        ? apiClient.get<unknown>(API_ENDPOINTS.reservations.list).then((response) => { if (isMounted) setReservations(getReservationRecords(response.data)); })
          .catch((error: unknown) => { console.error('Error al cargar reservas para el dashboard:', error); if (isMounted) { setReservations([]); setReservationsError(true); } })
          .finally(() => { if (isMounted) setReservationsLoading(false); })
        : Promise.resolve().then(() => { if (isMounted) setReservationsLoading(false); });

      const catalogRequest = apiClient.get<unknown>(API_ENDPOINTS.catalog.list)
        .then((response) => { if (isMounted) setUnits(getCatalogRecords(response.data)); })
        .catch((error: unknown) => { console.error('Error al cargar alojamientos para el dashboard:', error); if (isMounted) setUnits([]); });

      const activityRequest = (isAdmin || isRecepcionista)
        ? fetchAuditEvents().then((activity) => {
            if (isMounted) {
              activity.sort((a, b) => (getReservationTimestamp(b.timestamp) ?? -Infinity) - (getReservationTimestamp(a.timestamp) ?? -Infinity));
              setRecentActivity(activity.slice(0, 8));
            }
          }).catch((error: unknown) => { console.error('Error al cargar actividad reciente:', error); if (isMounted) { setRecentActivity([]); setActivityError(true); } })
          .finally(() => { if (isMounted) setActivityLoading(false); })
        : Promise.resolve().then(() => { if (isMounted) setActivityLoading(false); });

      await Promise.all([reservationsRequest, catalogRequest, activityRequest]);
    };
    fetchDashboardData();
    return () => { isMounted = false; };
  }, [isAdmin, isRecepcionista, isHuesped]);

  const monthlyReservations = useMemo<MonthlyReservationPoint[]>(() => {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const monthKey = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`;
      return { monthKey, label: new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(monthDate).replace('.', ''), count: 0, percentage: 0 };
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
    months.forEach((month) => { month.percentage = total ? Math.round((month.count / total) * 100) : 0; });
    return months;
  }, [reservations]);
  const maxMonthlyCount = Math.max(1, ...monthlyReservations.map((month) => month.count));

  const upcomingReservations = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return reservations
      .filter((reservation) => scheduledReservationStatuses.has(normalizeStatus(reservation.status ?? reservation.estado)))
      .map((reservation) => ({ ...reservation, checkInTimestamp: getReservationTimestamp(reservation.startDate ?? reservation.checkInDate) }))
      .filter((reservation) => reservation.checkInTimestamp !== null && reservation.checkInTimestamp >= today.getTime())
      .sort((a, b) => a.checkInTimestamp! - b.checkInTimestamp!).slice(0, 8);
  }, [reservations]);
  const nextGuestReservation = upcomingReservations[0];

  const metrics = useMemo(() => {
    const todayKey = getTodayKey(); const monthKey = todayKey.slice(0, 7);
    let activeStays = 0, approvalPending = 0, arrivalsToday = 0, departuresToday = 0, checkInsThisMonth = 0;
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
    return reservations.filter((r) => getDateKey(r.startDate ?? r.checkInDate) === todayKey && scheduledReservationStatuses.has(normalizeStatus(r.status ?? r.estado)))
      .sort((a, b) => (getReservationTimestamp(a.startDate ?? a.checkInDate) ?? 0) - (getReservationTimestamp(b.startDate ?? b.checkInDate) ?? 0));
  }, [reservations]);
  const departuresTodayList = useMemo(() => {
    const todayKey = getTodayKey();
    return reservations.filter((r) => getDateKey(r.endDate ?? r.checkOutDate) === todayKey && normalizeStatus(r.status ?? r.estado) === 'EN_ESTADIA');
  }, [reservations]);
  const guestReservationList = useMemo(() => reservations.map((r) => ({ ...r, startTimestamp: getReservationTimestamp(r.startDate ?? r.checkInDate) }))
    .sort((a, b) => (b.startTimestamp ?? -Infinity) - (a.startTimestamp ?? -Infinity)).slice(0, 6), [reservations]);

  const occupancyPercentage = units.length > 0 ? Math.round((metrics.activeStays / units.length) * 100) : null;
  const getUnitName = (reservation: DashboardReservation) => {
    const unitId = reservation.unitId ?? reservation.alojamientoId ?? reservation.unit?.unitId ?? reservation.unit?.id;
    const catalogUnit = units.find((unit) => String(unit.unitId ?? unit.id) === String(unitId ?? ''));
    return reservation.unitName || reservation.unit?.name || catalogUnit?.name || (unitId !== undefined ? `Unidad #${unitId}` : 'Alojamiento no informado');
  };

  const renderReservationListRow = (reservation: DashboardReservation, index: number, note?: string) => (
    <div key={reservation.id ?? reservation.code ?? `dashboard-row-${index}`} className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-slate-100 last:border-0">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{reservation.guestName ?? reservation.guestId ?? '—'}</p>
        <p className="mt-0.5 truncate text-xs text-slate-500">{reservation.code ? `${reservation.code} · ` : ''}{getUnitName(reservation)}{note ? ` · ${note}` : ''}</p>
      </div>
      <StatusChip status={reservation.status ?? reservation.estado} />
    </div>
  );

  const shell = (children: ReactNode) => <div className="min-h-screen bg-slate-50 font-sans text-slate-900"><main className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-8">{children}</main></div>;
  const hero = (label: string, value: string | number, caption: string, stats: { label: string; value: string | number; hint: string }[], progress?: number) => (
    <section className="mt-7 relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in">
      <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white"><path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" /></svg>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
        <div>
          <p className="text-xs tracking-wider text-slate-300 uppercase">{label}</p>
          <p className="mt-1 text-5xl sm:text-6xl leading-none font-semibold tabular-nums">{value}</p>
          {progress !== undefined && <div className="mt-4 h-2 max-w-xs overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-sky-300" style={{ width: `${Math.min(progress, 100)}%` }} /></div>}
          <p className="mt-3 text-sm text-slate-300">{caption}</p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">{stats.map((s) => <Stat key={s.label} {...s} />)}</div>
      </div>
    </section>
  );

  if (isHuesped && !isAdmin && !isRecepcionista) {
    return shell(<>
      <div>
        <p className="text-xs font-medium tracking-wider text-blue-600 uppercase">Panel de huésped</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">¡Hola, {fullName || 'Huésped'}! 👋</h1>
        <p className="mt-1.5 text-slate-500">Revisa el estado de tus reservas y los detalles de tu próxima estadía.</p>
      </div>
      {hero('Próxima estadía', nextGuestReservation ? getStatusLabel(nextGuestReservation.status ?? nextGuestReservation.estado) : '—', nextGuestReservation ? `${getUnitName(nextGuestReservation)} · Check-in ${formatReservationDate(nextGuestReservation.startDate ?? nextGuestReservation.checkInDate)}` : 'No tienes próximas reservas confirmadas.', [
        { label: 'Mis reservas', value: reservations.length, hint: 'registradas' },
        { label: 'Próximas', value: upcomingReservations.length, hint: 'confirmadas' },
        { label: 'En estadía', value: reservations.filter(r => normalizeStatus(r.status ?? r.estado) === 'EN_ESTADIA').length, hint: 'ahora' },
        { label: 'Check-out', value: nextGuestReservation ? formatReservationDate(nextGuestReservation.endDate ?? nextGuestReservation.checkOutDate) : '—', hint: 'próxima salida' },
      ])}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Mis reservas" subtitle="Tus reservas más recientes y su estado actual" action={<Link to="/reservations" className="text-xs font-semibold text-blue-600 hover:text-blue-700">Gestionar</Link>}>
          <div>
            {reservationsLoading ? <div className="p-5 space-y-3 animate-pulse">{[1,2,3].map(i => <div key={i} className="h-8 bg-slate-100 rounded" />)}</div>
              : reservationsError ? <p className="py-10 text-center text-sm text-slate-400">No se pudieron cargar tus reservas</p>
              : guestReservationList.length > 0 ? guestReservationList.map((r, i) => renderReservationListRow(r, i, `${formatReservationDate(r.startDate ?? r.checkInDate)} → ${formatReservationDate(r.endDate ?? r.checkOutDate)}`))
              : <p className="py-10 text-center text-sm text-slate-400">Todavía no tienes reservas registradas</p>}
          </div>
        </Panel>
        <Panel title="Soporte al huésped" subtitle="¿Necesitas ayuda con tus fechas o equipaje?">
          <div className="p-5">
            <p className="text-sm text-slate-500 mb-4">Nuestro equipo de recepción puede ayudarte por WhatsApp.</p>
            <a href="https://wa.me/56900000000" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700">Contactar recepción</a>
          </div>
        </Panel>
      </div>
    </>);
  }

  if (isRecepcionista && !isAdmin) {
    return shell(<>
      <div>
        <p className="text-xs font-medium tracking-wider text-blue-600 uppercase">Vista recepción</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Panel de control — {fullName}</h1>
        <p className="mt-1.5 text-slate-500">Llegadas, salidas y reservas del día.</p>
      </div>
      {hero('Operación del día', metrics.arrivalsToday, `Llegadas programadas para hoy · ${getCurrentMonthLabel()}`, [
        { label: 'Salidas hoy', value: metrics.departuresToday, hint: 'pendientes de check-out' },
        { label: 'En estadía', value: metrics.activeStays, hint: 'huéspedes alojados' },
        { label: 'Por confirmar', value: metrics.approvalPending, hint: 'esperando aprobación' },
        { label: 'Check-ins mes', value: metrics.checkInsThisMonth, hint: 'en el mes actual' },
      ])}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Llegadas de hoy" subtitle="Reservas confirmadas con check-in programado para hoy">
          <div>{reservationsLoading ? <div className="p-5 space-y-3 animate-pulse">{[1,2,3].map(i=><div key={i} className="h-8 bg-slate-100 rounded"/>)}</div> : reservationsError ? <p className="py-10 text-center text-sm text-slate-400">No se pudieron cargar las reservas</p> : arrivalsTodayList.length > 0 ? arrivalsTodayList.map((r,i)=>renderReservationListRow(r,i,`Hasta ${formatReservationDate(r.endDate ?? r.checkOutDate)}`)) : <p className="py-10 text-center text-sm text-slate-400">No hay llegadas programadas para hoy</p>}</div>
        </Panel>
        <Panel title="Salidas de hoy" subtitle="Huéspedes en estadía cuyo check-out es hoy">
          <div>{reservationsLoading ? <div className="p-5 space-y-3 animate-pulse">{[1,2,3].map(i=><div key={i} className="h-8 bg-slate-100 rounded"/>)}</div> : reservationsError ? <p className="py-10 text-center text-sm text-slate-400">No se pudieron cargar las reservas</p> : departuresTodayList.length > 0 ? departuresTodayList.map((r,i)=>renderReservationListRow(r,i,`Desde ${formatReservationDate(r.startDate ?? r.checkInDate)}`)) : <p className="py-10 text-center text-sm text-slate-400">No hay salidas programadas para hoy</p>}</div>
        </Panel>
      </div>
      <div className="mt-6"><Panel title="Próximas llegadas" subtitle="Reservas confirmadas ordenadas por fecha de check-in" action={<Link to="/reservations" className="text-xs font-semibold text-blue-600 hover:text-blue-700">Gestionar reservas</Link>}>
        <div>{reservationsLoading ? <div className="p-5 space-y-3 animate-pulse">{[1,2,3,4].map(i=><div key={i} className="h-8 bg-slate-100 rounded"/>)}</div> : reservationsError ? <p className="py-10 text-center text-sm text-slate-400">No se pudieron cargar las reservas</p> : upcomingReservations.length > 0 ? upcomingReservations.map((r,i)=>renderReservationListRow(r,i,`Check-in ${formatReservationDate(r.startDate ?? r.checkInDate)}`)) : <p className="py-10 text-center text-sm text-slate-400">No hay próximas llegadas registradas</p>}</div>
      </Panel></div>
      <div className="mt-6"><ActivityFeed loading={activityLoading} error={activityError} events={recentActivity} /></div>
    </>);
  }

  if (isAdmin) {
    return shell(<>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-blue-600 uppercase">Vista administrador</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Panel de control — {fullName}</h1>
          <p className="mt-1.5 text-slate-500">Consolidado general y rendimiento operacional de AndesStay.</p>
        </div>
        <Link to="/reports" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Ver reportería <Icon className="h-4 w-4"><path d="M5 12h14M13 6l6 6-6 6" /></Icon></Link>
      </div>
      {hero('Ocupación activa', occupancyPercentage === null ? '—' : `${occupancyPercentage}%`, units.length > 0 ? `${metrics.activeStays} de ${units.length} unidades en estadía` : 'Sin datos de catálogo', [
        { label: 'Pendientes', value: metrics.approvalPending, hint: 'por aprobar' },
        { label: 'Llegadas hoy', value: metrics.arrivalsToday, hint: 'check-ins programados' },
        { label: 'Check-ins mes', value: metrics.checkInsThisMonth, hint: getCurrentMonthLabel().toLowerCase() },
        { label: 'Reservas', value: reservations.length, hint: 'en total' },
      ], occupancyPercentage ?? 0)}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Reservas por mes" subtitle="Check-in de reservas no canceladas · últimos 6 meses">
          <div className="flex h-64 items-end justify-between gap-3 px-5 pb-5 pt-6">
            {reservationsLoading ? <div className="flex h-full w-full items-end gap-2 animate-pulse">{Array.from({length:6},(_,i)=><div key={i} className="h-3/4 w-full rounded-t-sm bg-slate-100"/>)}</div>
              : monthlyReservations.map((month) => (
                <div key={month.monthKey} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" title={`${month.count} reservas · ${month.percentage}%`}>
                  <span className="text-xs font-semibold text-slate-600">{month.count}</span>
                  <div className="flex h-40 w-full items-end justify-center">
                    <div className="w-full max-w-14 rounded-t-xl bg-blue-600 transition-all" style={{ height: `${Math.max(month.count > 0 ? 4 : 2, (month.count / maxMonthlyCount) * 100)}%`, opacity: month.count ? 1 : 0.15 }} />
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">{month.label}</span>
                </div>
              ))}
          </div>
          {!reservationsLoading && monthlyReservations.every((m) => m.count === 0) && <p className="pb-5 text-center text-xs text-slate-400">No hay reservas con check-in en los últimos 6 meses</p>}
        </Panel>
        <Panel title="Próximas reservas" subtitle="Ordenadas por fecha de check-in" action={<Link to="/reservations" className="text-xs font-semibold text-blue-600 hover:text-blue-700">Ver todas</Link>}>
          <div>
            {reservationsLoading ? <div className="p-5 space-y-3 animate-pulse">{[1,2,3,4].map(i=><div key={i} className="h-8 bg-slate-100 rounded"/>)}</div>
              : reservationsError ? <p className="py-10 text-center text-sm text-slate-400">No se pudieron cargar las reservas</p>
              : upcomingReservations.length > 0 ? upcomingReservations.slice(0,4).map((reservation, index) => {
                const date = reservation.startDate ?? reservation.checkInDate;
                return (
                  <div key={reservation.id ?? reservation.code ?? `${date}-${index}`} className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100 last:border-0">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{reservation.guestName ?? reservation.guestId ?? '—'}</p><p className="truncate text-xs text-slate-500">{getUnitName(reservation)}</p></div>
                    <div className="text-right shrink-0"><p className="text-sm font-medium text-slate-700">{formatReservationDate(date)}</p><div className="mt-1"><StatusChip status={reservation.status ?? reservation.estado} /></div></div>
                  </div>
                );
              }) : <p className="py-10 text-center text-sm text-slate-400">No hay próximas reservas confirmadas</p>}
          </div>
        </Panel>
      </div>
      <div className="mt-6"><ActivityFeed loading={activityLoading} error={activityError} events={recentActivity.slice(0, 5)} linkTo="/audit" /></div>
    </>);
  }

  return shell(<>
    <div>
      <p className="text-xs font-medium tracking-wider text-blue-600 uppercase">Panel de control</p>
      <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Panel de control — {fullName}</h1>
      <p className="mt-1.5 text-slate-500">{isAuditor ? 'Vista Auditor: acceso de solo lectura a la trazabilidad de reservas.' : 'Vista general: tu cuenta aún no tiene secciones operativas asignadas.'}</p>
    </div>
    <div className="mt-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {isAuditor ? (
        <><h3 className="text-base font-semibold text-slate-900">Acceso de auditoría</h3><p className="mt-1 text-sm text-slate-500">Tu cuenta está habilitada para revisar la trazabilidad de las reservas desde la sección de Auditoría.</p><Link to="/audit" className="mt-4 inline-flex items-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700">Ir a Auditoría</Link></>
      ) : (
        <><h3 className="text-base font-semibold text-slate-900">Sin secciones operativas asignadas</h3><p className="mt-1 text-sm text-slate-500">Tu cuenta no tiene un rol operativo asignado todavía. Contacta a un administrador para habilitar tus accesos.</p></>
      )}
    </div>
  </>);
}
