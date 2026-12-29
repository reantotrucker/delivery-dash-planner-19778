import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import Reports from "./pages/Reports";
import Occurrences from "./pages/Occurrences";
import NotFound from "./pages/NotFound";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import UserManagement from "./pages/UserManagement";
import OmieImport from "./pages/OmieImport";
import { canCheckOmieInvoice } from "@/lib/omieInvoiceChecks";
import Locations from "./pages/Locations";
import DailySummary from "./pages/DailySummary";
import StoreComparison from "./pages/StoreComparison";
import ConferenceReport from "./pages/ConferenceReport";

import Expedition from "./pages/Expedition";
import TvPanel from "./pages/TvPanel";
import InteriorDelivery from "./pages/InteriorDelivery";
import ManualLabels from "./pages/ManualLabels";
import LiveRoute from "./pages/LiveRoute";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppLayout } from "./components/layout/AppLayout";
import { useAuth } from "./hooks/useAuth";
import { CompanyProvider } from "./hooks/useCompany";

const queryClient = new QueryClient();

const ProtectedWithLayout = ({ children, requireAdmin = false, allow }: { children: React.ReactNode; requireAdmin?: boolean; allow?: (role: string | null) => boolean }) => {
  const { user } = useAuth();
  
  if (!user) {
    return <ProtectedRoute requireAdmin={requireAdmin} allow={allow}>{children}</ProtectedRoute>;
  }
  
  return (
    <ProtectedRoute requireAdmin={requireAdmin} allow={allow}>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <CompanyProvider>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route
              path="/"
              element={
                <ProtectedWithLayout>
                  <Dashboard />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedWithLayout requireAdmin>
                  <Settings />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedWithLayout>
                  <Reports />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/occurrences"
              element={
                <ProtectedWithLayout>
                  <Occurrences />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/expedition"
              element={
                <ProtectedWithLayout>
                  <Expedition />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/tv"
              element={
                <ProtectedRoute>
                  <TvPanel />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedWithLayout requireAdmin>
                  <UserManagement />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/omie-import"
              element={
                <ProtectedWithLayout allow={canCheckOmieInvoice}>
                  <OmieImport />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/locations"
              element={
                <ProtectedWithLayout>
                  <Locations />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/daily-summary"
              element={
                <ProtectedWithLayout>
                  <DailySummary />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/comparison"
              element={
                <ProtectedWithLayout requireAdmin>
                  <StoreComparison />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/conference-report"
              element={
                <ProtectedWithLayout requireAdmin>
                  <ConferenceReport />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/interior"
              element={
                <ProtectedWithLayout>
                  <InteriorDelivery />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/live-route"
              element={
                <ProtectedWithLayout>
                  <LiveRoute />
                </ProtectedWithLayout>
              }
            />
            <Route
              path="/labels"
              element={
                <ProtectedWithLayout>
                  <ManualLabels />
                </ProtectedWithLayout>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </CompanyProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
