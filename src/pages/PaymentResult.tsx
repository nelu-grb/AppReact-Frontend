import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, TriangleAlert, XCircle } from 'lucide-react';
import { confirmWebpayPayment } from '../services/webpayService';
import { buttonClass } from '../components/ui';

type ViewState = 'processing' | 'success' | 'cancelled' | 'rejected';

const VIEW_META: Record<Exclude<ViewState, 'processing'>, { title: string; message: string; icon: typeof CheckCircle2; tone: string; ring: string }> = {
  success: {
    title: '¡Pago exitoso!',
    message: 'Tu reserva quedó pagada y lista para tu llegada.',
    icon: CheckCircle2,
    tone: 'text-success',
    ring: 'bg-success-soft',
  },
  cancelled: {
    title: 'Pago cancelado',
    message: 'Cancelaste el proceso de pago. Tu reserva sigue guardada.',
    icon: TriangleAlert,
    tone: 'text-warning',
    ring: 'bg-warning-soft',
  },
  rejected: {
    title: 'Pago rechazado',
    message: 'Hubo un problema al procesar tu tarjeta o conectarse al banco.',
    icon: XCircle,
    tone: 'text-destructive',
    ring: 'bg-destructive/10',
  },
};

export default function PaymentResult() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [view, setView] = useState<ViewState>('processing');
  const [reservationId, setReservationId] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const tokenWs = searchParams.get('token_ws');
    const status = searchParams.get('status');

    if (status === 'cancelled') {
      setView('cancelled');
      return;
    }

    if (!tokenWs) {
      setView('rejected');
      return;
    }

    setSearchParams({}, { replace: true });

    confirmWebpayPayment(tokenWs)
      .then((result) => {
        setReservationId(String(result.reservationId));
        setView(result.status === 'APPROVED' ? 'success' : 'rejected');
      })
      .catch(() => setView('rejected'));
  }, [searchParams, setSearchParams]);

  const meta = view === 'processing' ? null : VIEW_META[view];
  const Icon = meta?.icon;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="card-surface w-full max-w-md p-8 text-center">
        {view === 'processing' && (
          <>
            <div className="mx-auto mb-5 grid size-16 place-items-center rounded-full bg-accent text-primary">
              <Clock className="size-8 animate-pulse" />
            </div>
            <h2 className="text-2xl font-semibold">Procesando tu pago…</h2>
            <p className="mt-2 text-sm text-muted-foreground">Estamos confirmando la transacción con Webpay.</p>
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Conectando con el banco
            </div>
          </>
        )}

        {meta && Icon && (
          <>
            <div className={`mx-auto mb-5 grid size-16 place-items-center rounded-full ${meta.ring} ${meta.tone}`}>
              <Icon className="size-8" />
            </div>
            <h2 className="text-2xl font-semibold">{meta.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {view === 'success' && reservationId ? `Tu reserva #${reservationId} quedó pagada y lista para tu llegada.` : meta.message}
            </p>
            <div className="mt-6 rounded-xl border border-border bg-background px-4 py-3 text-left text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">Webpay · Transacción segura</p>
              <p className="mt-1">El estado de tu reserva se actualizó automáticamente en el sistema.</p>
            </div>
            <button type="button" onClick={() => navigate('/reservations')} className={buttonClass('default', 'default', 'mt-6 w-full')}>
              <ArrowLeft className="size-4" /> Volver a mis reservas
            </button>
          </>
        )}
      </div>
    </div>
  );
}
