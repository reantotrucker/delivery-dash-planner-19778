import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";

type ProtectedRouteProps = {
  children: ReactNode;
  requireAdmin?: boolean;
  /** Regra de acesso por perfil; quando informada, substitui requireAdmin. */
  allow?: (role: string | null) => boolean;
};

export function ProtectedRoute({ children, requireAdmin = false, allow }: ProtectedRouteProps) {
  const { user, isAdmin, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (allow) {
    // O perfil chega logo depois do usuário: espera antes de decidir.
    if (role === null) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      );
    }
    if (!allow(role)) return <Navigate to="/" replace />;
  } else if (requireAdmin && !isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
