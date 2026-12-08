import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchAuditEvents, type AuditEvent } from '../services/auditService';

const EVENT_TYPES = [
  { key: 'CREATED', label: 'Creaciones', match: (n: string) => n.includes('CREA') },
  { key: 'STATUS', label: 'Cambios de estado', match: (n: string) => n.includes('STATUS_UPDATED') || n.includes('UPDATED') || n.includes('CONFIRM') },
  { key: 'CHECKIN', label: 'Check-ins', match: (n: string) => n.includes('CHECKIN') || n.includes('CHECK-IN') },
  { key: 'CANCEL', label: 'Cancelaciones', match: (n: string) => n.includes('CANCEL') },
] as const;

const normAction = (action: string) => (action || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

function getEventVisuals(action: string) {
  const norm = normAction(action);
  if (norm.includes('CREA')) return { title: 'Reserva creada', icon: <Icon className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></Icon>, iconBg: 'bg-blue-50 text-blue-600', badgeBg: 'bg-blue-50 text-blue-700' };
  if (norm.includes('CONFIRM')) return { title: 'Reserva confirmada', icon: <Icon className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path d="m8.5 12.5 2.5 2.5 4.5-5" /></Icon>, iconBg: 'bg-emerald-50 text-emerald-600', badgeBg: 'bg-emerald-50 text-emerald-700' };
  if (norm.includes('CHECKIN') || norm.includes('CHECK-IN')) return { title: 'Check-in registrado', icon: <Icon className="h-4 w-4"><path d="M15 3h4v18h-4M10 17l5-5-5-5M15 12H3" /></Icon>, iconBg: 'bg-amber-50 text-amber-600', badgeBg: 'bg-amber-50 text-amber-700' };
  if (norm.includes('CHECKOUT') || norm.includes('CHECK-OUT')) return { title: 'Check-out registrado', icon: <Icon className="h-4 w-4"><path d="M9 21H5V3h4M14 7l5 5-5 5M19 12H9" /></Icon>, iconBg: 'bg-violet-50 text-violet-600', badgeBg: 'bg-violet-50 text-violet-700' };
  if (norm.includes('CANCEL')) return { title: 'Reserva cancelada', icon: <Icon className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path d="m8.5 8.5 7 7m0-7-7 7" /></Icon>, iconBg: 'bg-rose-50 text-rose-600', badgeBg: 'bg-rose-50 text-rose-700' };
  if (norm.includes('STATUS_UPDATED') || norm.includes('UPDATED')) return { title: 'Estado actualizado', icon: <Icon className="h-4 w-4"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v6h-6" /></Icon>, iconBg: 'bg-violet-50 text-violet-600', badgeBg: 'bg-violet-50 text-violet-700' };
  return { title: action || 'Actualización de evento', icon: <Icon className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path d="M12 8v4l2.5 2.5" /></Icon>, iconBg: 'bg-slate-100 text-slate-600', badgeBg: 'bg-slate-100 text-slate-700' };
}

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

const formatTime = (timestamp?: string) => {
  const date = parseEventTimestamp(timestamp);
  if (!date) return '—';
  return new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'America/Santiago' }).format(date);
};

export default function Audit() {
  const { isAdmin, isAuditor } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<AuditEvent | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>('TODOS');

  const canViewAudit = isAdmin || isAuditor;

  const loadEvents = async () => {
    try {
      setLoading(true);
      const auditEvents = await fetchAuditEvents();
      setEvents(auditEvents);
      setLoadError(false);
    } catch (error: unknown) {
      console.error('Error al cargar los eventos de auditoría:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!canViewAudit) return;
    let isMounted = true;
    const fetchData = async () => { if (isMounted) await loadEvents(); };
    void fetchData();
    const refreshInterval = window.setInterval(() => { void fetchData(); }, 10_000);
    return () => { isMounted = false; window.clearInterval(refreshInterval); };
  }, [canViewAudit]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { TODOS: events.length };
    for (const t of EVENT_TYPES) c[t.key] = events.filter((e) => t.match(normAction(e.action || ''))).length;
    return c;
  }, [events]);

  const filteredEvents = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    return events.filter((evt) => {
      const norm = normAction(evt.action || '');
      const matchesType = typeFilter === 'TODOS' || EVENT_TYPES.find((t) => t.key === typeFilter)?.match(norm);
      if (!matchesType) return false;
      if (!term) return true;
      return [evt.action, evt.user, evt.reservationId, evt.id, evt.details, evt.title, evt.guestName, evt.status]
        .some((v) => String(v || '').toLowerCase().includes(term));
    }).sort((a, b) => (parseEventTimestamp(b.timestamp)?.getTime() ?? 0) - (parseEventTimestamp(a.timestamp)?.getTime() ?? 0));
  }, [events, searchTerm, typeFilter]);

  const groupedEvents = useMemo(() => {
    const groups: { [key: string]: AuditEvent[] } = {};
    filteredEvents.forEach((evt) => {
      let dateKey = 'EVENTOS RECIENTES';
      const date = parseEventTimestamp(evt.timestamp);
      if (date) {
        dateKey = date.toLocaleDateString('es-CL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Santiago' });
        dateKey = dateKey.charAt(0).toUpperCase() + dateKey.slice(1);
      }
      (groups[dateKey] ??= []).push(evt);
    });
    return groups;
  }, [filteredEvents]);

  if (!canViewAudit) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
        <div className="bg-white rounded-2xl border border-red-100 p-8 max-w-md w-full text-center shadow-sm">
          <div className="w-12 h-12 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-lg">✕</div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">Acceso Restringido</h2>
          <p className="text-sm text-slate-500">No posees los permisos necesarios (Auditor o Admin) para consultar los eventos de auditoría.</p>
        </div>
      </div>
    );
  }

  const uniqueUsers = new Set(events.map((e) => e.user).filter(Boolean)).size;

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <main className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-wider text-blue-600 uppercase">
              <span className="relative flex h-2 w-2" aria-hidden="true"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
              Servicio de auditoría
            </p>
            <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Timeline de auditoría</h1>
            <p className="mt-1.5 text-slate-500">Registro cronológico de eventos recibidos y consultados desde el servicio de auditoría.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void loadEvents()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Icon className="h-4 w-4"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v6h-6" /></Icon>Actualizar
            </button>
          </div>
        </div>

        <section aria-label="Resumen auditoría" className="mt-7 relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in stagger-1">
          <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white"><path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" /></svg>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Eventos registrados</p>
              <p className="mt-1 text-6xl leading-none font-semibold tabular-nums">{events.length}</p>
              <p className="mt-3 text-sm text-slate-300">Últimas 48 horas / flujo reciente</p>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">
              {EVENT_TYPES.slice(0, 3).map((t) => (
                <div key={t.key}><p className="text-xs tracking-wider text-slate-300 uppercase">{t.label}</p><p className="mt-1 text-4xl font-semibold tabular-nums">{counts[t.key] || 0}</p><p className="mt-0.5 text-sm text-slate-300">eventos</p></div>
              ))}
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Usuarios</p><p className="mt-1 text-4xl font-semibold tabular-nums">{uniqueUsers}</p><p className="mt-0.5 text-sm text-slate-300">con actividad</p></div>
            </div>
          </div>
        </section>

        <div className="mt-8 flex flex-col gap-4">
          <div role="group" aria-label="Tipo de evento" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {[{ key: 'TODOS', label: 'Todos' }, ...EVENT_TYPES].map((t) => {
              const active = typeFilter === t.key;
              return (
                <button key={t.key} type="button" onClick={() => setTypeFilter(t.key)} className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${active ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}>
                  {t.label}
                  <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>{counts[t.key] || 0}</span>
                </button>
              );
            })}
          </div>
          <div className="relative max-w-md">
            <Icon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Icon>
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Buscar por evento, usuario, reserva..." className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
          </div>
        </div>

        <div className="mt-6 space-y-6 animate-fade-up stagger-2">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">Cargando eventos de auditoría…</div>
          ) : loadError ? (
            <div className="rounded-2xl border border-red-100 bg-white p-12 text-center">
              <p className="font-semibold text-slate-700">No se pudieron cargar los eventos</p>
              <p className="text-slate-400 mt-1 text-sm">Revisa la conexión con el servicio de auditoría.</p>
              <button type="button" onClick={() => void loadEvents()} className="mt-4 text-sm font-semibold text-blue-600 hover:text-blue-700">Reintentar</button>
            </div>
          ) : Object.keys(groupedEvents).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">No se encontraron eventos registrados.</div>
          ) : (
            Object.entries(groupedEvents).map(([dateLabel, groupList]) => (
              <section key={dateLabel} className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{dateLabel}</h3>
                  <span className="text-xs text-slate-400">{groupList.length} evento{groupList.length > 1 ? 's' : ''}</span>
                </div>
                <div className="relative space-y-3 border-l border-slate-200 pl-5">
                  {groupList.map((evt, idx) => {
                    const visuals = getEventVisuals(evt.action || '');
                    const eventTitle = evt.title || visuals.title || evt.action || '—';
                    const changeDescription = evt.details || (evt.previousState && evt.newState ? `${evt.previousState} → ${evt.newState}` : evt.reservationSummary) || '';
                    const statusLabel = evt.status || evt.action || '—';
                    return (
                      <article key={evt.id || idx} className="relative rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm transition-colors hover:bg-slate-50/40 sm:grid sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                        <span className="absolute -left-[1.45rem] top-5 sm:top-1/2 sm:-translate-y-1/2 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600" />
                        <p className="font-mono text-xs font-semibold text-slate-700 tabular-nums pl-1 sm:pl-0">{formatTime(evt.timestamp)}</p>
                        <div className="mt-2 sm:mt-0 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-semibold text-sm text-slate-900">{eventTitle}</span>
                            {evt.reservationId && <span className="font-mono text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">{evt.reservationId}</span>}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5 truncate">
                            {[evt.user || 'Sistema', changeDescription].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <div className="mt-3 sm:mt-0 flex items-center gap-2 justify-between sm:justify-end border-t sm:border-t-0 border-slate-100 pt-3 sm:pt-0">
                          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-md uppercase tracking-wide ${visuals.badgeBg}`}>{statusLabel}</span>
                          <button type="button" onClick={() => setSelectedEvent(evt)} className="text-xs font-semibold text-slate-500 hover:text-blue-600 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors">
                            JSON
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </main>

      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-slate-900">Inspector de evento</h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{selectedEvent.id || '—'}{selectedEvent.reservationId ? ` — Reserva ${selectedEvent.reservationId}` : ''}</p>
              </div>
              <button type="button" onClick={() => setSelectedEvent(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label="Cerrar">
                <Icon className="h-4 w-4"><path d="M18 6 6 18M6 6l12 12" /></Icon>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Resumen de transacción</span>
                <p className="text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 text-sm">{selectedEvent.details || 'Sin detalles adicionales registrados'}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Raw Event Payload (JSON)</span>
                <pre className="bg-slate-900 text-emerald-400 p-4 rounded-xl text-[11px] font-mono overflow-x-auto max-h-60 leading-relaxed">{JSON.stringify(selectedEvent.payload || selectedEvent, null, 2)}</pre>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button type="button" onClick={() => setSelectedEvent(null)} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm px-4 py-2 rounded-xl">Cerrar Inspector</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
