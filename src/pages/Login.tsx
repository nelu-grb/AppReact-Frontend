import { useMsal } from '@azure/msal-react';
import { Mountain } from 'lucide-react';
import { loginRequest } from '../config/authConfig';
import { buttonClass, Panel } from '../components/ui';

export default function Login() {
  const { instance } = useMsal();

  // Función que redirige al inicio de sesión de Microsoft al hacer clic
  const handleLogin = () => {
    instance.loginRedirect(loginRequest).catch((error) => {
      console.error('Error en la autenticación con Azure AD:', error);
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="relative hidden overflow-hidden bg-hero p-8 text-hero-foreground lg:flex lg:flex-col lg:justify-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-hero-foreground/10 text-hero-foreground">
            <Mountain className="size-7" />
          </span>
          <p className="eyebrow mt-6 text-hero-muted">Hospitalidad, conectada</p>
          <h1 className="mt-3 max-w-md text-4xl font-semibold tracking-tight sm:text-5xl">
            Hospitalidad en cada estadía
          </h1>
          <p className="mt-3 max-w-md text-sm text-hero-muted">
            Gestiona reservas, catálogo y reportes desde un solo lugar.
          </p>
        </section>

        <section className="flex items-center justify-center px-4 py-16 sm:px-8">
          <Panel title="Acceso Corporativo" subtitle="Autenticación segura mediante Azure AD para gestionar reservas, catálogo y reportes.">
            <div className="p-6">
              <button type="button" onClick={handleLogin} className={buttonClass('default', 'default', 'w-full')}>
                <span className="text-sm font-semibold">Iniciar sesión con Microsoft</span>
              </button>
              <div className="mt-6 pt-4 border-t border-border w-full text-center">
                <p className="text-xs text-muted-foreground">¿No tienes acceso? Contacta a tu administrador.</p>
              </div>
            </div>
          </Panel>
        </section>
      </div>
    </div>
  );
}
