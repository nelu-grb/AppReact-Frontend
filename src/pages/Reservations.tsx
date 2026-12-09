import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { formatCLP, cleanCLP } from '../utils/formatters';
import { AsyncStateHandler } from '../utils/AsyncStateHandler';
import { parseApiError } from '../utils/errorHandler';
import { getReservations, createReservation, updateReservationStatus, type ReservationRequest, type ReservationResponse } from '../services/reservationService';
import { initiateWebpayCheckout } from '../services/webpayService';
import apiClient from '../services/apiClient';
import { API_ENDPOINTS } from '../config/apiConfig';

export interface Reservation {
  id: string;
  code: string;
  guestId: string;
  guestEmail: string;
  unitName: string;
  checkInDate: string;
  checkOutDate: string;
  status: 'CREADA' | 'CONFIRMADA' | 'CHECKIN_PENDIENTE' | 'EN_ESTADIA' | 'CHECKOUT' | 'CANCELADA';
  amount: string;
}

const reservationStatusFilters: Array<{ status: Reservation['status']; label: string }> = [
  { status: 'CREADA', label: 'Creadas' },
  { status: 'CONFIRMADA', label: 'Confirmadas' },
  { status: 'CHECKIN_PENDIENTE', label: 'Check-in pendiente' },
  { status: 'EN_ESTADIA', label: 'En estadía' },
  { status: 'CHECKOUT', label: 'Check-out' },
  { status: 'CANCELADA', label: 'Canceladas' },
];

const confirmedReservationStatuses = new Set(['CONFIRMADA', 'CHECKIN_PENDIENTE', 'EN_ESTADIA', 'CHECKOUT']);

const getInitials = (name: string) => {
  if (!name) return '??';
  const parts = name.split(' ');
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const normalizeStatus = (status: string) => status.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const isInStayStatus = (status: string) => normalizeStatus(status) === 'EN_ESTADIA';

type ReservationAction = { label: string; nextStatus: Reservation['status']; danger?: boolean };

const getAvailableActions = (status: Reservation['status']): ReservationAction[] => {
  switch (normalizeStatus(status)) {
    case 'CREADA': return [{ label: 'Cancelar reserva', nextStatus: 'CANCELADA', danger: true }];
    case 'CONFIRMADA': return [
      { label: 'Registrar pago recibido', nextStatus: 'CHECKIN_PENDIENTE' },
      { label: 'Realizar check-in', nextStatus: 'EN_ESTADIA' },
      { label: 'Cancelar reserva', nextStatus: 'CANCELADA', danger: true },
    ];
    case 'CHECKIN_PENDIENTE': return [{ label: 'Realizar check-in', nextStatus: 'EN_ESTADIA' }];
    case 'EN_ESTADIA': return [{ label: 'Realizar check-out', nextStatus: 'CHECKOUT' }];
    default: return [];
  }
};

function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>;
}

export default function Reservations() {
  const { fullName, userEmail, isAdmin, isRecepcionista, isHuesped } = useAuth();
  const canManageStatus = isAdmin || isRecepcionista;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedUnitId = Number(searchParams.get('unitId')) || null;

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingReservationId, setUpdatingReservationId] = useState<string | null>(null);
  const [payingReservationId, setPayingReservationId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(() => Boolean(requestedUnitId));

  // Al llegar desde el catálogo (?unitId=X) abre el modal con esa unidad precargada
  // y limpia el parámetro del URL para que un reload no vuelva a abrir el formulario.
  useEffect(() => {
    if (!requestedUnitId) return;
    setIsModalOpen(true);
    setSearchParams({}, { replace: true });
  }, [requestedUnitId, setSearchParams]);
  const [availableUnits, setAvailableUnits] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    guestId: fullName || '',
    guestEmail: isHuesped ? userEmail || '' : '',
    unitId: requestedUnitId || 1,
    checkInDate: '',
    checkOutDate: '',
    amount: '',
  });

  const fetchReservations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getReservations();
      if (Array.isArray(data)) {
        const mapped: Reservation[] = data.map((item: ReservationResponse) => {
          const resUnitId = String(item.unitId ?? item.unit?.id ?? '');
          const matchedUnit = availableUnits.find((u: any) => String(u.unitId ?? u.id) === resUnitId);
          return {
            id: String(item.id || item.code || Date.now()),
            code: item.code || `AS-${item.id || Math.floor(1000 + Math.random() * 9000)}`,
            guestId: item.guestId || 'Huésped',
            guestEmail: item.guestEmail || 'correo@dominio.com',
            unitName: item.unitName || matchedUnit?.name || (resUnitId ? `Unidad #${resUnitId}` : 'Sin Asignar'),
            checkInDate: item.startDate,
            checkOutDate: item.endDate,
            status: item.status || 'CREADA',
            amount: String(item.totalAmount ?? 0),
          };
        });
        setReservations(mapped);
      }
    } catch (err) { setError(parseApiError(err)); }
    finally { setLoading(false); }
  }, [availableUnits]);

  useEffect(() => { fetchReservations(); }, [fetchReservations]);

  const handleUpdateStatus = async (id: string, nextStatus: Reservation['status']) => {
    try {
      setUpdatingReservationId(id);
      await updateReservationStatus(id, nextStatus);
      setReservations((prev) => prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
    } catch (err) { alert(parseApiError(err)); }
    finally { setUpdatingReservationId(null); }
  };

  useEffect(() => {
    if (!openMenuId) return;
    const closeMenu = () => setOpenMenuId(null);
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeMenu(); };
    document.addEventListener('click', closeMenu);
    document.addEventListener('keydown', handleKeyDown);
    return () => { document.removeEventListener('click', closeMenu); document.removeEventListener('keydown', handleKeyDown); };
  }, [openMenuId]);

  const handleActionClick = (reservation: Reservation, action: ReservationAction) => {
    setOpenMenuId(null);
    if (action.danger && !window.confirm(`¿Cancelar la reserva de ${reservation.guestId} (${reservation.code})? Esta acción no se puede deshacer.`)) return;
    handleUpdateStatus(reservation.id, action.nextStatus);
  };

  const handlePayReservation = async (reservationId: string) => {
    try {
      setPayingReservationId(reservationId);
      const { url, token } = await initiateWebpayCheckout(reservationId);
      if (!url || !token) throw new Error('El backend no devolvió la URL y el token de Webpay.');
      const paymentUrl = new URL(url);
      if (paymentUrl.protocol !== 'https:' && paymentUrl.protocol !== 'http:') throw new Error('El backend devolvió una URL de pago no válida.');
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = paymentUrl.toString();
      const tokenInput = document.createElement('input');
      tokenInput.type = 'hidden';
      tokenInput.name = 'token_ws';
      tokenInput.value = token;
      form.appendChild(tokenInput);
      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      alert(err instanceof Error ? err.message : parseApiError(err));
      setPayingReservationId(null);
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.guestId || !formData.guestEmail || !formData.checkInDate || !formData.checkOutDate) { alert('Por favor completa todos los campos requeridos.'); return; }
    if (new Date(formData.checkOutDate) <= new Date(formData.checkInDate)) { alert('La fecha de salida debe ser posterior a la fecha de entrada.'); return; }
    const payload: ReservationRequest = { unitId: formData.unitId, guestId: formData.guestId, guestEmail: formData.guestEmail, startDate: formData.checkInDate, endDate: formData.checkOutDate };
    try {
      setIsCreating(true);
      await createReservation(payload);
      setIsModalOpen(false);
      await fetchReservations();
    } catch (err) { alert(err instanceof Error ? err.message : parseApiError(err)); }
    finally { setIsCreating(false); }
  };

  const filteredReservations = useMemo(() => reservations.filter((res) => {
    const matchesStatus = statusFilter === 'ALL' || normalizeStatus(res.status) === normalizeStatus(statusFilter);
    const q = searchQuery.toLowerCase();
    const matchesSearch = res.guestId.toLowerCase().includes(q) || res.code.toLowerCase().includes(q) || res.unitName.toLowerCase().includes(q) || res.guestEmail.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  }), [reservations, statusFilter, searchQuery]);

  const metrics = useMemo(() => {
    const monthLabel = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' }).format(new Date());
    const approvalPending = reservations.filter((r) => normalizeStatus(r.status) === 'CREADA').length;
    const activeStays = reservations.filter((r) => isInStayStatus(r.status)).length;
    const confirmedReservations = reservations.filter((r) => confirmedReservationStatuses.has(normalizeStatus(r.status)));
    const confirmedValue = confirmedReservations.reduce((total, r) => total + cleanCLP(r.amount), 0);
    return { total: reservations.length, approvalPending, activeStays, confirmedValue, monthLabel: `${monthLabel.charAt(0).toLocaleUpperCase('es-CL')}${monthLabel.slice(1)}` };
  }, [reservations]);

  const getStatusBadge = (status: Reservation['status']) => {
    switch (normalizeStatus(status)) {
      case 'CREADA': return 'bg-blue-50 text-blue-700';
      case 'CONFIRMADA': return 'bg-emerald-50 text-emerald-700';
      case 'CHECKIN_PENDIENTE': case 'EN_ESTADIA': return 'bg-amber-50 text-amber-700';
      case 'CHECKOUT': return 'bg-slate-100 text-slate-700';
      case 'CANCELADA': return 'bg-rose-50 text-rose-700';
      default: return 'bg-slate-100 text-slate-600';
    }
  };

  useEffect(() => {
    const fetchUnitsForModal = async () => {
      try {
        const response = await apiClient.get(API_ENDPOINTS.catalog.list);
        const unitsData = Array.isArray(response.data) ? response.data : (response.data?.content || []);
        setAvailableUnits(unitsData);
      } catch (error) { console.error("Error al cargar habitaciones para el modal:", error); }
    };
    fetchUnitsForModal();
  }, []);

  useEffect(() => {
    if (formData.checkInDate && formData.checkOutDate && formData.unitId) {
      const start = new Date(formData.checkInDate);
      const end = new Date(formData.checkOutDate);
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      const noches = diffDays > 0 ? diffDays : 1;
      const cabana = availableUnits.find((u: any) => String(u.unitId) === String(formData.unitId) || String(u.id) === String(formData.unitId));
      const precioPorNoche = cabana?.pricePerNight || cabana?.price || 0;
      const totalCalculado = (noches * precioPorNoche).toString();
      setFormData(prev => prev.amount !== totalCalculado ? { ...prev, amount: totalCalculado } : prev);
    }
  }, [formData.checkInDate, formData.checkOutDate, formData.unitId, availableUnits]);

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <main className="mx-auto max-w-[1440px] px-4 pt-8 pb-16 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-wider text-blue-600 uppercase">
              <Icon className="h-4 w-4"><path d="M3 21h18M5 21V7l8-4 8 4v14M9 10h.01M9 14h.01M9 18h.01M15 10h.01M15 14h.01M15 18h.01" /></Icon>
              Hotel Cordillera · Santiago, Chile
            </p>
            <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">Gestión de reservas</h1>
            <p className="mt-1.5 text-slate-500">Todo listo para una gran estadía. Gestiona cada reserva en un solo lugar.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { setFormData((prev) => ({ ...prev, guestId: canManageStatus ? '' : fullName || '', guestEmail: canManageStatus ? '' : userEmail || '' })); setIsModalOpen(true); }} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
              <Icon className="h-4 w-4"><path d="M12 5v14M5 12h14" /></Icon>Nueva reserva
            </button>
          </div>
        </div>

        <section aria-label="Resumen reservas" className="mt-7 relative isolate overflow-hidden rounded-3xl bg-slate-900 px-6 py-7 text-white sm:px-9 animate-scale-in stagger-1">
          <svg viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-white"><path d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z" fill="currentColor" opacity="0.05" /></svg>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-end">
            <div>
              <p className="text-xs tracking-wider text-slate-300 uppercase">Valor reservado</p>
              <p className="mt-1 text-4xl sm:text-5xl leading-none font-semibold tabular-nums">{formatCLP(metrics.confirmedValue)}</p>
              <p className="mt-3 text-sm text-slate-300">Confirmadas y estadías no canceladas · {metrics.monthLabel}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 lg:border-l lg:border-white/15 lg:pl-9">
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Total</p><p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.total}</p><p className="mt-0.5 text-sm text-slate-300">registradas</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Pendientes</p><p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.approvalPending}</p><p className="mt-0.5 text-sm text-slate-300">por aprobar</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">En estadía</p><p className="mt-1 text-4xl font-semibold tabular-nums">{metrics.activeStays}</p><p className="mt-0.5 text-sm text-slate-300">ahora mismo</p></div>
              <div><p className="text-xs tracking-wider text-slate-300 uppercase">Filtradas</p><p className="mt-1 text-4xl font-semibold tabular-nums">{filteredReservations.length}</p><p className="mt-0.5 text-sm text-slate-300">en vista</p></div>
            </div>
          </div>
        </section>

        <div className="mt-8 flex flex-col gap-4">
          <div role="group" aria-label="Estado reserva" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {[{ key: 'ALL', label: 'Todas', count: reservations.length }, ...reservationStatusFilters.map((s) => ({ key: s.status, label: s.label, count: reservations.filter((r) => normalizeStatus(r.status) === normalizeStatus(s.status)).length }))].map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button key={tab.key} type="button" onClick={() => setStatusFilter(tab.key)} className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${active ? 'border-blue-600 bg-blue-600 text-white' : 'bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}>
                  {tab.label}
                  <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>{tab.count}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1 sm:max-w-md">
              <Icon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Icon>
              <input type="search" placeholder="Buscar huésped, reserva, alojamiento o correo" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            </div>
            <div className="h-10 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-600">
              <Icon className="h-4 w-4 text-slate-400"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></Icon>{metrics.monthLabel}
            </div>
          </div>
        </div>

        <div className="mt-6 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden animate-fade-up stagger-2">
          <AsyncStateHandler loading={loading} error={error} isEmpty={reservations.length === 0} emptyMessage="No hay reservas registradas." onRetry={fetchReservations}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="px-6 py-4">Huésped / Reserva</th>
                    <th className="px-6 py-4">Estadía</th>
                    <th className="px-6 py-4">Alojamiento</th>
                    <th className="px-6 py-4">Estado</th>
                    <th className="px-6 py-4 text-right">Total</th>
                    <th className="px-4 py-4 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReservations.map((res, index) => {
                    const matchedUnit = availableUnits.find((u: any) => u.name === res.unitName) || { location: 'Por asignar' };
                    const rowActions = canManageStatus ? getAvailableActions(res.status) : [];
                    const openUp = index >= filteredReservations.length - 2;
                    return (
                      <tr key={res.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-xs font-semibold text-slate-600 shrink-0">{getInitials(res.guestId)}</div>
                            <div>
                              <div className="font-semibold text-sm text-slate-900">{res.guestId}</div>
                              <div className="text-xs text-slate-400"><span className="font-mono text-slate-500">{res.code}</span> · {res.guestEmail}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-slate-900 whitespace-nowrap">{res.checkInDate} <span className="text-slate-400 font-normal mx-1">→</span> {res.checkOutDate}</div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm font-medium text-slate-900">{res.unitName}</div>
                          <div className="text-xs text-slate-400">{(matchedUnit as any).location || 'Por asignar'}</div>
                        </td>
                        <td className="px-6 py-4"><span className={`text-[10px] font-bold px-2.5 py-1 rounded-md uppercase tracking-wide ${getStatusBadge(res.status)}`}>{isInStayStatus(res.status) ? 'EN ESTADÍA' : res.status.replace('_', ' ')}</span></td>
                        <td className="px-6 py-4 text-right text-sm font-bold text-slate-900">{formatCLP(res.amount).replace('$', 'US$ ')}</td>
                        <td className="px-4 py-4 text-right">
                          {(canManageStatus || isHuesped) && (
                            <div className="flex items-center justify-end gap-2">
                              {updatingReservationId === res.id ? <span className="text-xs text-blue-500 animate-pulse">...</span> : (
                                <>
                                  {isHuesped && res.status === 'CREADA' && <span className="text-xs text-slate-500">En revisión por el administrador</span>}
                                  {isHuesped && res.status === 'CONFIRMADA' && (
                                    <button type="button" onClick={() => handlePayReservation(res.id)} disabled={payingReservationId === res.id} className="text-xs text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-3 py-2 rounded-lg font-semibold">
                                      {payingReservationId === res.id ? 'Conectando con Webpay…' : 'Pagar con Webpay'}
                                    </button>
                                  )}
                                  {isHuesped && res.status === 'CHECKIN_PENDIENTE' && <span className="text-xs text-green-700 font-semibold">¡Pagada! Lista para tu llegada.</span>}
                                  {canManageStatus && normalizeStatus(res.status) === 'CREADA' && (
                                    <button type="button" onClick={() => handleUpdateStatus(res.id, 'CONFIRMADA')} disabled={updatingReservationId === res.id} className="text-xs text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 px-2 py-1 rounded font-medium">
                                      {updatingReservationId === res.id ? 'Aprobando…' : 'Aprobar'}
                                    </button>
                                  )}
                                  {rowActions.length > 0 && (
                                    <div className="relative">
                                      <button type="button" aria-label="Acciones de la reserva" aria-haspopup="menu" aria-expanded={openMenuId === res.id} onClick={(event) => { event.stopPropagation(); setOpenMenuId(openMenuId === res.id ? null : res.id); }} className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors">
                                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" /></svg>
                                      </button>
                                      {openMenuId === res.id && (
                                        <div role="menu" className={`absolute right-0 z-20 w-56 rounded-xl border border-slate-100 bg-white py-1 shadow-lg ${openUp ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
                                          {rowActions.map((action) => (
                                            <button key={action.label} type="button" role="menuitem" onClick={() => handleActionClick(res, action)} disabled={updatingReservationId === res.id} className={`block w-full px-3 py-2 text-left text-xs font-medium transition-colors disabled:opacity-50 ${action.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'}`}>
                                              {action.label}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AsyncStateHandler>
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
            <div>Mostrando {filteredReservations.length} de {reservations.length} reservas</div>
          </div>
        </div>
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 animate-scale-in">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Nueva Reserva</h2>
                <p className="text-sm text-slate-500 mt-1">Registra una nueva estadía en el sistema.</p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="Cerrar"><Icon className="h-4 w-4"><path d="M18 6 6 18M6 6l12 12" /></Icon></button>
            </div>
            <form onSubmit={handleCreateReservation} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nombre Huésped</label>
                <input type="text" required readOnly={!canManageStatus} value={formData.guestId} onChange={(e) => setFormData({ ...formData, guestId: e.target.value })} className={`w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none transition-all ${canManageStatus ? 'focus:ring-2 focus:ring-blue-100 focus:border-blue-500' : 'bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Correo Electrónico</label>
                <input type="email" required readOnly={!canManageStatus} value={formData.guestEmail} onChange={(e) => setFormData({ ...formData, guestEmail: e.target.value })} className={`w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none transition-all ${canManageStatus ? 'focus:ring-2 focus:ring-blue-100 focus:border-blue-500' : 'bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                {!canManageStatus && <p className="text-[11px] text-slate-400 mt-1">Se usarán los datos de tu cuenta para registrar esta reserva.</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Alojamiento</label>
                <select value={formData.unitId} onChange={(e) => setFormData({ ...formData, unitId: Number(e.target.value) })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 bg-white" required>
                  <option value="">Seleccione una habitación...</option>
                  {availableUnits.map((unit: any) => <option key={unit.unitId || unit.id} value={unit.unitId || unit.id}>{unit.name} - ${Number(unit.pricePerNight || 0).toLocaleString('es-CL')} / noche</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Check-in</label><input type="date" required value={formData.checkInDate} onChange={(e) => setFormData({ ...formData, checkInDate: e.target.value })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Check-out</label><input type="date" required value={formData.checkOutDate} onChange={(e) => setFormData({ ...formData, checkOutDate: e.target.value })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" /></div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Monto Estimado</label>
                <input type="text" readOnly value={formatCLP(formData.amount)} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none bg-slate-50 text-slate-500 font-semibold cursor-not-allowed" placeholder="$0" />
              </div>
              <div className="flex justify-end gap-3 pt-5 border-t border-slate-100">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={isCreating} className="px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 rounded-xl">Cancelar</button>
                <button type="submit" disabled={isCreating} className="px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-50">{isCreating ? 'Creando...' : 'Crear reserva'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
