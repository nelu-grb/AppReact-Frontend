/* Utilidades de presentación compartidas por las vistas. */

export const normalizeStatus = (status?: string) =>
  status ? status.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() : '';

export type ReservationTone = 'success' | 'warning' | 'info' | 'primary' | 'danger' | 'muted';

export const reservationStatusLabel = (status?: string): string => {
  switch (normalizeStatus(status)) {
    case 'CREADA':
      return 'Creada';
    case 'CONFIRMADA':
      return 'Confirmada';
    case 'CHECKIN_PENDIENTE':
      return 'Check-in pendiente';
    case 'EN_ESTADIA':
      return 'En estadía';
    case 'CHECKOUT':
      return 'Check-out';
    case 'CANCELADA':
      return 'Cancelada';
    default:
      return 'Sin estado';
  }
};

export const reservationStatusTone = (status?: string): ReservationTone => {
  switch (normalizeStatus(status)) {
    case 'CREADA':
      return 'info';
    case 'CONFIRMADA':
      return 'success';
    case 'CHECKIN_PENDIENTE':
    case 'EN_ESTADIA':
      return 'warning';
    case 'CHECKOUT':
      return 'muted';
    case 'CANCELADA':
      return 'danger';
    default:
      return 'muted';
  }
};

/** Fecha corta en formato chileno, tolerante a valores vacíos. */
export const fechaCL = (value?: string, withTime = false): string => {
  if (!value) return '—';
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
};
