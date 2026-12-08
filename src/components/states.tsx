import type { ReactNode } from 'react';
import { AlertCircle, FolderSearch, RefreshCw } from 'lucide-react';
import { Button } from './ui';

export function EmptyState({
  title = 'No encontramos resultados',
  message = 'Prueba con otros filtros o una búsqueda diferente.',
  onReset,
  children,
}: {
  title?: string;
  message?: string;
  onReset?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-3 py-10 text-center">
      <FolderSearch className="size-9 text-primary" aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
      {onReset && (
        <Button variant="outline" onClick={onReset}>
          <RefreshCw className="size-4" /> Limpiar filtros
        </Button>
      )}
      {children}
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry: () => void; message?: string }) {
  return (
    <div
      role="alert"
      className="flex min-h-56 flex-col items-center justify-center gap-4 text-center"
    >
      <AlertCircle className="size-9 text-destructive" aria-hidden />
      <h2 className="text-lg font-semibold">No pudimos cargar esta información</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {message ?? 'Inténtalo nuevamente. Tus datos no se han modificado.'}
      </p>
      <Button onClick={onRetry}>
        <RefreshCw className="size-4" /> Reintentar
      </Button>
    </div>
  );
}

export function LoadingState({ message = 'Cargando información de AndesStay…' }: { message?: string }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-4 text-center" role="status">
      <div className="size-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      <p className="text-sm font-medium text-muted-foreground">{message}</p>
    </div>
  );
}
