import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../context/AuthContext';
import apiClient from '../services/apiClient';
import { API_ENDPOINTS } from '../config/apiConfig';
import { getReservations, type ReservationResponse } from '../services/reservationService';
import { fetchReportKpis, fetchReportRows, parseReportEvent, type ReportKpis, type ReportRow, type ReservationReportEvent } from '../services/reportService';

type TimeRange = 'last24h' | 'last7d' | 'last30d';
const RANGE_OPTIONS: Array<{ value: TimeRange; label: string; hours: number }> = [
  { value: 'last24h', label: 'Últimas 24 horas', hours: 24 },
  { value: 'last7d', label: 'Últimos 7 días', hours: 24 * 7 },
  { value: 'last30d', label: 'Últimos 30 días', hours: 24 * 30 },
];

interface UnitDto { unitId: number; name: string; city: string; type: string; rooms?: number; pricePerNight?: number; availability?: boolean; }
interface ReportData { kpis: ReportKpis; rows: ReportRow[]; reservations: ReservationResponse[]; units: UnitDto[]; }

const formatCLP = (value: number) => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
const formatHour = (date: Date) => date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
const formatClock = (date: Date) => date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' });
const parseBucketKey = (key: string): Date => new Date(key.replace(/\[.*?\]$/, ''));
const formatDayHour = (date: Date) => `${date.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })} · ${formatHour(date)}`;
const formatDayHourUtc = (date: Date) => `${date.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} · ${date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}`;
const parseEventTimestamp = (timestamp?: string) => {
  if (!timestamp) return null;
  const raw = timestamp.trim();
  const hasTimezone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw);
  const isoNoTz = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw);
  const spaceNoTz = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw);
  const normalized = hasTimezone ? raw : isoNoTz ? `${raw}Z` : spaceNoTz ? `${raw.replace(' ', 'T')}Z` : raw;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};
const formatEventTime = (date: Date) => {
  const tz = 'America/Santiago';
  const now = new Date();
  const sameDay = date.toLocaleDateString('es-CL', { timeZone: tz }) === now.toLocaleDateString('es-CL', { timeZone: tz });
  const time = date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
  return sameDay ? time : `${date.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', timeZone: tz })} · ${time}`;
};
const formatRelative = (date: Date) => {
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return 'ahora';
  if (diffMinutes < 60) return `hace ${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  return `hace ${Math.floor(diffHours / 24)} d`;
};
const reservationRef = (event: ReservationReportEvent | null) => event?.reservationId !== undefined && event?.reservationId !== null ? `AS-${event.reservationId}` : '—';
const describeActor = (actor?: string) => {
  if (!actor) return 'Sistema';
  const normalized = actor.trim().toUpperCase();
  if (normalized === 'SYSTEM_WEBPAY') return 'Sistema · Webpay';
  if (normalized === 'SYSTEM') return 'Sistema';
  if (normalized.startsWith('SYSTEM_')) { const suffix = normalized.slice('SYSTEM_'.length).replaceAll('_', ' ').toLowerCase(); return `Sistema · ${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`; }
  return actor;
};
const unitTypeLabel = (type?: string) => {
  if (!type) return '—';
  const normalized = type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (normalized === 'HABITACION') return 'Habitación';
  if (normalized === 'SUITE') return 'Suite';
  if (normalized === 'CABANA') return 'Cabaña';
  if (normalized === 'HOSTAL') return 'Hostal';
  if (normalized === 'LODGE') return 'Lodge';
  return type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
};

function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>;
}

export default function Reports() {
  const { isAdmin } = useAuth();
  const [timeRange, setTimeRange] = useState<TimeRange>('last7d');
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState<boolean>(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const canViewReports = isAdmin;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const [kpis, rows, reservations, unitsResponse] = await Promise.all([
        fetchReportKpis(), fetchReportRows(), getReservations(),
        apiClient.get<UnitDto[] | { content: UnitDto[] }>(API_ENDPOINTS.catalog.list),
      ]);
      const rawUnits = Array.isArray(unitsResponse.data) ? unitsResponse.data : unitsResponse.data?.content ?? [];
      setData({ kpis, rows, reservations, units: rawUnits });
      setLastUpdated(new Date());
    } catch (caught) {
      if (isAxiosError(caught) && caught.response?.status === 403) setForbidden(true);
      else { setError('No se pudieron cargar los datos de reportería. Verifica que los servicios estén disponibles.'); console.error('Error al cargar reportería:', caught); }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rangeHours = RANGE_OPTIONS.find((option) => option.value === timeRange)?.hours ?? 24;
  const rangeLabel = RANGE_OPTIONS.find((option) => option.value === timeRange)?.label ?? '';
  const cutoff = useMemo(() => Date.now() - rangeHours * 60 * 60 * 1000, [rangeHours]);

  const analytics = useMemo(() => {
    if (!data) return null;
    const { kpis, rows, reservations, units } = data;
    const buckets = Object.entries(kpis.reservationsByHour ?? {})
      .map(([hour, count]) => ({ at: parseBucketKey(hour), count: Number(count) || 0 }))
      .filter((bucket) => !Number.isNaN(bucket.at.getTime()) && bucket.at.getTime() >= cutoff)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    const totalInRange = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const avgPerHour = buckets.length > 0 ? totalInRange / buckets.length : 0;
    const peakBucket = buckets.reduce<{ at: Date; count: number } | null>((best, bucket) => (best === null || bucket.count > best.count ? bucket : best), null);
    const maxBucketCount = buckets.reduce((max, bucket) => Math.max(max, bucket.count), 1);
    const events = rows.map(parseReportEvent).filter((event): event is ReservationReportEvent => event !== null);
    const cycleSamples = events
      .filter((event) => event.eventType === 'RESERVATION_STATUS_UPDATED' && event.status === 'CONFIRMADA' && typeof event.timestamp === 'number' && event.timestamp >= cutoff && typeof event.createdAt === 'string' && typeof event.updatedAt === 'string')
      .map((event) => (new Date(event.updatedAt as string).getTime() - new Date(event.createdAt as string).getTime()) / 60000)
      .filter((minutes) => Number.isFinite(minutes) && minutes >= 0);
    const cycleMinutes = cycleSamples.length > 0 ? cycleSamples.reduce((sum, minutes) => sum + minutes, 0) / cycleSamples.length : Number(kpis.averageCycleTimeMinutes) || 0;
    const activeOccupancy = Number(kpis.activeOccupancy) || 0;
    const totalUnits = units.length;
    const occupancyPct = totalUnits > 0 ? (activeOccupancy / totalUnits) * 100 : 0;
    const perUnit = new Map<string, { bookings: number; revenue: number }>();
    for (const reservation of reservations) {
      if (reservation.status === 'CANCELADA') continue;
      const key = String(reservation.unitId);
      const aggregate = perUnit.get(key) ?? { bookings: 0, revenue: 0 };
      aggregate.bookings += 1;
      aggregate.revenue += Number(reservation.totalAmount) || 0;
      perUnit.set(key, aggregate);
    }
    const unitsById = new Map(units.map((unit) => [String(unit.unitId), unit]));
    const topUnits = [...perUnit.entries()].map(([unitId, aggregate]) => {
      const unit = unitsById.get(unitId);
      return { unitId, name: unit?.name ?? `Unidad #${unitId}`, city: unit?.city ?? '—', type: unit?.type, bookings: aggregate.bookings, revenue: aggregate.revenue };
    }).sort((a, b) => b.bookings - a.bookings || b.revenue - a.revenue).slice(0, 8);
    const maxBookings = topUnits.length > 0 ? topUnits[0].bookings : 0;
    const recentEvents = [...rows].sort((a, b) => (parseEventTimestamp(b.createdAt)?.getTime() ?? 0) - (parseEventTimestamp(a.createdAt)?.getTime() ?? 0)).slice(0, 8);
    return { buckets, maxBucketCount, totalInRange, avgPerHour, peakBucket, cycleMinutes, cycleSamplesCount: cycleSamples.length, activeOccupancy, totalUnits, occupancyPct, topUnits, maxBookings, recentEvents };
  }, [data, cutoff]);

  const handleExport = () => {
    if (!data || !analytics) return;
    const separator = ';';
    const lines: string[] = [];
    lines.push(['Reportería AndesStay', 'Generado', new Date().toLocaleString('es-CL')].join(separator));
    lines.push(['Rango', rangeLabel].join(separator));
    lines.push(['Reservas en el rango', analytics.totalInRange].join(separator));
    lines.push(['Reservas por hora (promedio por hora activa)', analytics.avgPerHour.toFixed(1)].join(separator));
    if (analytics.peakBucket) lines.push(['Hora punta', formatDayHourUtc(analytics.peakBucket.at), `${analytics.peakBucket.count} reservas`].join(separator));
    lines.push(['Tiempo de ciclo promedio (min)', Math.round(analytics.cycleMinutes), analytics.cycleSamplesCount > 0 ? `${analytics.cycleSamplesCount} confirmaciones en el rango` : 'histórico global'].join(separator));
    lines.push(['Ocupación activa', `${analytics.occupancyPct.toFixed(1)}%`, `${analytics.activeOccupancy} de ${analytics.totalUnits} unidades en estadía`].join(separator));
    lines.push('');
    lines.push(['Unidad', 'Código', 'Destino', 'Tipo', 'Reservas', 'Demanda relativa (%)', 'Ingresos (CLP)'].join(separator));
    for (const unit of analytics.topUnits) {
      const demand = analytics.maxBookings > 0 ? Math.round((unit.bookings / analytics.maxBookings) * 100) : 0;
      lines.push([`"${unit.name.replaceAll('"', '""')}"`, `U${unit.unitId}`, `"${unit.city.replaceAll('"', '""')}"`, unitTypeLabel(unit.type), unit.bookings, demand, Math.round(unit.revenue)].join(separator));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `reporteria-andesstay-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  if (!canViewReports) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
        <div className="bg-white rounded-2xl border border-red-100 p-8 max-w-md w-full text-center shadow-sm">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-lg">✕</div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Acceso Restringido</h2>
          <p className="text-sm text-slate-500">No posees los permisos requeridos para acceder al panel de reportería y métricas consolidadas.</p>
        </div>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
        <div className="bg-white rounded-2xl border border-amber-100 p-8 max-w-md w-full text-center shadow-sm">
          <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-lg">!</div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Sin permisos en el servicio</h2>
          <p className="text-sm text-slate-500">El servicio de reportería rechazó la solicitud (403). El backend restringe <code>/reports</code> al rol ADMIN.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <main className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-wider text-blue-600 uppercase">
              <span className={`inline-flex h-2 w-2 rounded-full ${error ? 'bg-slate-400' : 'bg-emerald-500'}`} />
              Kafka Live Stream
            </p>
            <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Reportería y analítica</h1>
            <p className="mt-1.5 text-slate-500">Indicadores clave procesados en tiempo real para la toma de decisiones.{lastUpdated && <span className="text-slate-400"> · Actualizado {formatClock(lastUpdated)} hrs</span>}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Icon className="h-4 w-4"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v6h-6" /></Icon>{loading ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button type="button" onClick={handleExport} disabled={!data || !analytics} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              <Icon className="h-4 w-4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></Icon>Exportar CSV
            </button>
          </div>
        </div>

        <section aria-label="Resumen reportería" className="mt-7 relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in stagger-1">
          <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white"><path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" /></svg>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Ingresos / demanda del período</p>
              <p className="mt-1 text-4xl sm:text-5xl leading-none font-semibold tabular-nums">{analytics ? formatCLP(analytics.topUnits.reduce((s, u) => s + u.revenue, 0)) : '—'}</p>
              <p className="mt-3 text-sm text-slate-300">{analytics ? `Sobre ${analytics.topUnits.length} unidades con demanda` : 'Cargando datos...'}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Reservas / hora</p><p className="mt-1 text-4xl font-semibold tabular-nums">{analytics ? analytics.avgPerHour.toFixed(1) : '—'}</p><p className="mt-0.5 text-sm text-slate-300">promedio activo</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Ciclo promedio</p><p className="mt-1 text-4xl font-semibold tabular-nums">{analytics ? (analytics.cycleMinutes < 1 ? '<1m' : `${Math.round(analytics.cycleMinutes)}m`) : '—'}</p><p className="mt-0.5 text-sm text-slate-300">creación → confirm.</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Ocupación</p><p className="mt-1 text-4xl font-semibold tabular-nums">{analytics ? `${analytics.occupancyPct.toFixed(0)}%` : '—'}</p><p className="mt-0.5 text-sm text-slate-300">{analytics ? `${analytics.activeOccupancy}/${analytics.totalUnits} uds.` : 'actual'}</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">En rango</p><p className="mt-1 text-4xl font-semibold tabular-nums">{analytics ? analytics.totalInRange : '—'}</p><p className="mt-0.5 text-sm text-slate-300">reservas creadas</p></div>
            </div>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Rango" className="flex gap-1.5">
            {RANGE_OPTIONS.map((opt) => {
              const active = timeRange === opt.value;
              return <button key={opt.value} type="button" onClick={() => setTimeRange(opt.value)} className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${active ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}>{opt.label}</button>;
            })}
          </div>
        </div>

        {error && data && (
          <div className="mt-4 flex items-center justify-between gap-4 bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3">
            <p className="text-xs font-semibold">{error}</p>
            <button type="button" onClick={() => void load()} className="text-xs font-bold underline underline-offset-2 hover:text-red-900">Reintentar</button>
          </div>
        )}

        {loading && !data && <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Cargando reportería...</div>}
        {error && !data && !loading && (
          <div className="mt-6 bg-white rounded-2xl border border-red-100 p-8 text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900 mb-1">No se pudo cargar la reportería</p>
            <p className="text-xs text-slate-500 mb-5">{error}</p>
            <button type="button" onClick={() => void load()} className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg">Reintentar</button>
          </div>
        )}

        {data && analytics && (
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden animate-fade-up stagger-2">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Unidades más demandadas</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Top alojamientos por volumen de reservas registradas (histórico)</p>
                </div>
                <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg">{analytics.topUnits.length} {analytics.topUnits.length === 1 ? 'unidad' : 'unidades'}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 uppercase tracking-wider">
                      <th className="px-5 py-3 font-medium">Unidad</th>
                      <th className="px-4 py-3 font-medium">Destino</th>
                      <th className="px-4 py-3 font-medium">Reservas</th>
                      <th className="px-4 py-3 font-medium">Demanda</th>
                      {isAdmin && <th className="px-5 py-3 font-medium text-right">Ingresos</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.topUnits.length === 0 && <tr><td colSpan={isAdmin ? 5 : 4} className="px-5 py-10 text-center text-slate-400">Todavía no hay reservas registradas para calcular la demanda.</td></tr>}
                    {analytics.topUnits.map((unit) => {
                      const demandPct = analytics.maxBookings > 0 ? Math.round((unit.bookings / analytics.maxBookings) * 100) : 0;
                      return (
                        <tr key={unit.unitId} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3"><p className="font-semibold text-slate-900">{unit.name}</p><p className="text-[10px] text-slate-400 font-semibold mt-0.5">U{unit.unitId} · {unitTypeLabel(unit.type)}</p></td>
                          <td className="px-4 py-3 text-slate-500">{unit.city}</td>
                          <td className="px-4 py-3 text-slate-700">{unit.bookings}</td>
                          <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="w-20 bg-slate-100 rounded-full h-1.5 overflow-hidden"><div className="bg-blue-600 h-1.5 rounded-full" style={{ width: `${demandPct}%` }} /></div><span className="text-xs font-semibold text-slate-600">{demandPct}%</span></div></td>
                          {isAdmin && <td className="px-5 py-3 text-right font-semibold text-slate-900">{formatCLP(unit.revenue)}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden animate-fade-up stagger-3">
              <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Eventos recientes</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Consumidos desde Kafka por ms-report</p>
                </div>
                <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">{analytics.recentEvents.length}</span>
              </div>
              {analytics.recentEvents.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-10 px-6">Todavía no se han recibido eventos de reservas.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {analytics.recentEvents.map((row) => {
                    const event = parseReportEvent(row);
                    const isCreated = event?.eventType === 'RESERVATION_CREATED';
                    const status = event?.status || '';
                    const normStatus = status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
                    const tone = isCreated
                      ? { badge: 'bg-emerald-50 text-emerald-700', label: 'Creada' }
                      : normStatus.includes('CANCEL')
                        ? { badge: 'bg-rose-50 text-rose-700', label: status || 'Cancelada' }
                        : normStatus.includes('CONFIRM')
                          ? { badge: 'bg-blue-50 text-blue-700', label: status || 'Confirmada' }
                          : normStatus.includes('ESTADIA') || normStatus.includes('CHECKIN')
                            ? { badge: 'bg-amber-50 text-amber-700', label: status || 'Actualizada' }
                            : { badge: 'bg-slate-100 text-slate-700', label: status || 'Actualizada' };
                    const occurredAt = parseEventTimestamp(row.createdAt);
                    return (
                      <li key={row.id} className="px-5 py-3.5 flex items-center gap-3 hover:bg-slate-50/60 transition-colors">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-sm font-semibold text-slate-900">Reserva {reservationRef(event)}</p>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide ${tone.badge}`}>{tone.label}</span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5 truncate">{describeActor(event?.actor)}</p>
                        </div>
                        {occurredAt && (
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-semibold text-slate-700 tabular-nums">{formatEventTime(occurredAt)}</p>
                            <p className="text-[11px] text-slate-400">{formatRelative(occurredAt)}</p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

       
      </main>
    </div>
  );
}
