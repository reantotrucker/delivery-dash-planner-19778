import { Home, BarChart3, Settings, Shield, LogOut, AlertTriangle, MapPin, MapPinned, PackageCheck, Radio, ClipboardList, ClipboardCheck, Users, GitCompare, Ship, Tag, FileDown } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { canCheckOmieInvoice } from "@/lib/omieInvoiceChecks";
import { useCompany } from "@/hooks/useCompany";

const navItems = [
  { title: "Rotas", url: "/", icon: Home, adminOnly: false },
  { title: "Exped.", url: "/expedition", icon: PackageCheck, adminOnly: false, expeditionOnly: true },
  { title: "Ocorr.", url: "/occurrences", icon: AlertTriangle, adminOnly: false },
  { title: "Locais", url: "/locations", icon: MapPin, adminOnly: false },
  { title: "Resumo", url: "/daily-summary", icon: ClipboardList, adminOnly: false },
  { title: "Interior", url: "/interior", icon: Ship, adminOnly: false, stockOnly: true },
  { title: "Ao vivo", url: "/live-route", icon: Radio, adminOnly: false, stockOnly: true },
  { title: "Etiqueta", url: "/labels", icon: Tag, adminOnly: false },
  { title: "Omie", url: "/omie-import", icon: FileDown, adminOnly: false, omieCheckers: true, hideWhenExpedition: true },
  
  { title: "Lojas", url: "/comparison", icon: GitCompare, adminOnly: true },
  { title: "Relatórios", url: "/reports", icon: BarChart3, adminOnly: false },
  { title: "Conferência", url: "/conference-report", icon: ClipboardCheck, adminOnly: true },
  { title: "Config", url: "/settings", icon: Settings, adminOnly: true },
  { title: "Usuários", url: "/admin/users", icon: Shield, adminOnly: true },
];

export function MobileNav() {
  const { user, role, isAdmin, signOut } = useAuth();
  const { hasExpedition, company } = useCompany();
  const location = useLocation();

  if (!user) return null;

  const filteredItems = navItems
    .filter(
      (item) =>
        (!item.adminOnly || isAdmin) &&
        (!(item as { omieCheckers?: boolean }).omieCheckers || canCheckOmieInvoice(role)) &&
        !((item as { hideWhenExpedition?: boolean }).hideWhenExpedition && hasExpedition) &&
        (!item.expeditionOnly || hasExpedition) &&
        (!(item as { stockOnly?: boolean }).stockOnly || company?.slug === "stock360")
    )
    .map((item) =>
      hasExpedition && item.url === "/" ? { ...item, title: "Separação" } : item
    );

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border z-50 safe-area-pb">
      <div className="flex items-center justify-around py-2 overflow-x-auto">
        {filteredItems.map((item) => {
          const isActive = location.pathname === item.url;
          return (
            <Link
              key={item.url}
              to={item.url}
              className={cn(
                "flex flex-col items-center gap-1 px-3 py-2 rounded-lg transition-all min-w-[60px]",
                isActive
                  ? "text-primary"
                  : "text-muted-foreground"
              )}
            >
              <item.icon className={cn("w-5 h-5", isActive && "scale-110")} />
              <span className="text-[10px] font-medium">{item.title}</span>
            </Link>
          );
        })}
        <button
          onClick={signOut}
          className="flex flex-col items-center gap-1 px-3 py-2 rounded-lg text-muted-foreground min-w-[60px]"
        >
          <LogOut className="w-5 h-5" />
          <span className="text-[10px] font-medium">Sair</span>
        </button>
      </div>
    </nav>
  );
}
