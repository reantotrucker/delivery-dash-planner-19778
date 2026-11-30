import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCompany } from "@/hooks/useCompany";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Check, X, Camera } from "lucide-react";
import { uploadVehiclePhoto, removeVehiclePhoto } from "@/lib/vehiclePhotos";
import { useVehiclePhotoUrls } from "@/hooks/useVehiclePhotoUrls";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import {
  driverSchema, 
  vehicleSchema, 
  consultantSchema, 
  paymentMethodSchema 
} from "@/lib/validations";
import { z } from "zod";

const Settings = () => {
  const { isAdmin } = useAuth();
  const { company, hasExpedition } = useCompany();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4">
          <h1 className="text-2xl font-bold text-primary">Configurações</h1>
          {company && (
            <p className="text-xs text-muted-foreground mt-1">
              Cadastros exclusivos de <span className="font-medium text-foreground">{company.name}</span>
            </p>
          )}
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <Tabs defaultValue="drivers">
          <TabsList className="mb-6 flex-wrap h-auto">
            <TabsTrigger value="drivers">Motoristas</TabsTrigger>
            <TabsTrigger value="vehicles">Veículos</TabsTrigger>
            <TabsTrigger value="consultants">Consultores</TabsTrigger>
            <TabsTrigger value="payments">Pagamentos</TabsTrigger>
            {hasExpedition && <TabsTrigger value="infos">Informações adicional</TabsTrigger>}
            <TabsTrigger value="sender">Dados da etiqueta</TabsTrigger>
          </TabsList>

          <TabsContent value="drivers">
            <DriversSettings />
          </TabsContent>

          <TabsContent value="vehicles">
            <VehiclesSettings />
          </TabsContent>

          <TabsContent value="consultants">
            <ConsultantsSettings />
          </TabsContent>

          <TabsContent value="payments">
            <PaymentMethodsSettings />
          </TabsContent>

          {hasExpedition && (
            <TabsContent value="infos">
              <ExtraInfosSettings />
            </TabsContent>
          )}

          <TabsContent value="sender">
            <SenderSettings />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};


const DriversSettings = () => {
  const { companyId } = useCompany();
  const [newDriver, setNewDriver] = useState({ name: "", color: "#FF6B00" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState({ name: "", color: "", default_vehicle_id: "" });

  const { data: drivers = [], refetch } = useQuery({
    queryKey: ["drivers", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("drivers").select("*").eq("company_id", companyId).order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ["vehicles", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("vehicles").select("*").eq("company_id", companyId).order("plate");
      if (error) throw error;
      return data;
    },
  });


  const addDriver = async () => {
    try {
      driverSchema.parse(newDriver);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase.from("drivers").insert({ ...newDriver, company_id: companyId });
    if (error) {
      toast.error("Erro ao adicionar motorista");
      return;
    }

    toast.success("Motorista adicionado");
    setNewDriver({ name: "", color: "#FF6B00" });
    refetch();
  };

  const startEdit = (driver: { id: string; name: string; color: string; default_vehicle_id?: string | null }) => {
    setEditingId(driver.id);
    setEditData({ name: driver.name, color: driver.color, default_vehicle_id: driver.default_vehicle_id || "" });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData({ name: "", color: "", default_vehicle_id: "" });
  };

  const saveEdit = async () => {
    if (!editingId) return;

    try {
      driverSchema.parse({ name: editData.name, color: editData.color });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase
      .from("drivers")
      .update({
        name: editData.name,
        color: editData.color,
        default_vehicle_id: editData.default_vehicle_id || null,
      })
      .eq("id", editingId);

    if (error) {
      toast.error("Erro ao atualizar motorista");
      return;
    }

    toast.success("Motorista atualizado");
    setEditingId(null);
    setEditData({ name: "", color: "", default_vehicle_id: "" });
    refetch();
  };

  const deleteDriver = async (id: string) => {
    const { error } = await supabase.from("drivers").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir motorista");
      return;
    }
    toast.success("Motorista excluído");
    refetch();
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Adicionar Motorista</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input
              value={newDriver.name}
              onChange={(e) => setNewDriver({ ...newDriver, name: e.target.value })}
              placeholder="Nome do motorista"
            />
          </div>
          <div className="space-y-2">
            <Label>Cor</Label>
            <Input
              type="color"
              value={newDriver.color}
              onChange={(e) => setNewDriver({ ...newDriver, color: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button onClick={addDriver} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Adicionar
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Motoristas Cadastrados</h2>
        <div className="space-y-2">
          {drivers.map((driver) => (
            <div key={driver.id} className="flex items-center justify-between p-3 border border-border rounded">
              {editingId === driver.id ? (
                <div className="flex items-center gap-3 flex-1 mr-4">
                  <Input
                    type="color"
                    value={editData.color}
                    onChange={(e) => setEditData({ ...editData, color: e.target.value })}
                    className="w-12 h-8 p-1"
                  />
                  <Input
                    value={editData.name}
                    onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                    className="flex-1"
                  />
                  <Select
                    value={editData.default_vehicle_id || "none"}
                    onValueChange={(v) => setEditData({ ...editData, default_vehicle_id: v === "none" ? "" : v })}
                  >
                    <SelectTrigger className="w-40">
                      <SelectValue placeholder="Veículo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem veículo</SelectItem>
                      {vehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>{v.plate}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div
                    className="w-6 h-6 rounded"
                    style={{ backgroundColor: driver.color }}
                  />
                  <span className="font-medium">{driver.name}</span>
                  {driver.default_vehicle_id && (
                    <span className="text-xs px-2 py-0.5 rounded bg-secondary text-muted-foreground font-mono">
                      {vehicles.find((v) => v.id === driver.default_vehicle_id)?.plate}
                    </span>
                  )}
                </div>
              )}
              <div className="flex gap-2">
                {editingId === driver.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={saveEdit}>
                      <Check className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={cancelEdit}>
                      <X className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(driver)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deleteDriver(driver.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const VehiclesSettings = () => {
  const { companyId } = useCompany();
  const [newVehicle, setNewVehicle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState("");
  const [editApelido, setEditApelido] = useState("");
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const { data: vehicles = [], refetch } = useQuery({
    queryKey: ["vehicles", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("vehicles").select("*").eq("company_id", companyId).order("plate");
      if (error) throw error;
      return data;
    },
  });

  const addVehicle = async () => {
    try {
      vehicleSchema.parse({ plate: newVehicle });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase.from("vehicles").insert({ plate: newVehicle, company_id: companyId });
    if (error) {
      toast.error("Erro ao adicionar veículo");
      return;
    }

    toast.success("Veículo adicionado");
    setNewVehicle("");
    refetch();
  };

  const photos = useVehiclePhotoUrls(vehicles.map((v) => v.foto_url));

  const startEdit = (vehicle: { id: string; plate: string; apelido?: string | null }) => {
    setEditingId(vehicle.id);
    setEditData(vehicle.plate);
    setEditApelido(vehicle.apelido ?? "");
  };

  const changePhoto = async (vehicle: { id: string; foto_url?: string | null }, file?: File) => {
    if (!file || !companyId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Escolha um arquivo de imagem");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A foto deve ter até 5 MB");
      return;
    }
    setUploadingId(vehicle.id);
    try {
      const path = await uploadVehiclePhoto(companyId, vehicle.id, file);
      const { error } = await supabase.from("vehicles").update({ foto_url: path }).eq("id", vehicle.id);
      if (error) {
        await removeVehiclePhoto(path);
        throw error;
      }
      await removeVehiclePhoto(vehicle.foto_url);
      toast.success("Foto atualizada");
      refetch();
    } catch {
      toast.error("Erro ao enviar a foto");
    } finally {
      setUploadingId(null);
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData("");
    setEditApelido("");
  };

  const saveEdit = async () => {
    if (!editingId) return;

    try {
      vehicleSchema.parse({ plate: editData });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase
      .from("vehicles")
      .update({ plate: editData, apelido: editApelido.trim() || null })
      .eq("id", editingId);

    if (error) {
      toast.error("Erro ao atualizar veículo");
      return;
    }

    toast.success("Veículo atualizado");
    setEditingId(null);
    setEditData("");
    setEditApelido("");
    refetch();
  };

  const deleteVehicle = async (id: string) => {
    const { error } = await supabase.from("vehicles").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir veículo");
      return;
    }
    toast.success("Veículo excluído");
    refetch();
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Adicionar Veículo</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Placa</Label>
            <Input
              value={newVehicle}
              onChange={(e) => setNewVehicle(e.target.value)}
              placeholder="QZF-3A06"
            />
          </div>
          <div className="flex items-end">
            <Button onClick={addVehicle} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Adicionar
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Veículos Cadastrados</h2>
        <div className="space-y-2">
          {vehicles.map((vehicle) => (
            <div key={vehicle.id} className="flex items-center justify-between p-3 border border-border rounded">
              <label
                className="relative mr-3 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-border bg-muted"
                title="Enviar foto"
              >
                {vehicle.foto_url && photos.data?.[vehicle.foto_url] ? (
                  <img src={photos.data[vehicle.foto_url]} alt={`Foto ${vehicle.plate}`} className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-4 w-4 text-muted-foreground" />
                )}
                {uploadingId === vehicle.id && <span className="absolute inset-0 bg-background/70" />}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  aria-label={`Enviar foto do veículo ${vehicle.plate}`}
                  disabled={uploadingId === vehicle.id}
                  onChange={(e) => {
                    changePhoto(vehicle, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {editingId === vehicle.id ? (
                <div className="flex flex-1 flex-col gap-2 mr-4 sm:flex-row">
                  <Input
                    value={editData}
                    onChange={(e) => setEditData(e.target.value)}
                    placeholder="Placa"
                    aria-label="Placa"
                  />
                  <Input
                    value={editApelido}
                    onChange={(e) => setEditApelido(e.target.value)}
                    placeholder="Apelido"
                    aria-label="Apelido"
                    maxLength={40}
                  />
                </div>
              ) : (
                <div className="flex-1 min-w-0">
                  <span className="font-medium">{vehicle.plate}</span>
                  {vehicle.apelido && <span className="ml-2 text-sm text-muted-foreground">{vehicle.apelido}</span>}
                </div>
              )}
              <div className="flex gap-2">
                {editingId === vehicle.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={saveEdit}>
                      <Check className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={cancelEdit}>
                      <X className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(vehicle)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deleteVehicle(vehicle.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const ConsultantsSettings = () => {
  const { companyId } = useCompany();
  const [newConsultant, setNewConsultant] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState("");

  const { data: consultants = [], refetch } = useQuery({
    queryKey: ["consultants", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("consultants").select("*").eq("company_id", companyId).order("name");
      if (error) throw error;
      return data;
    },
  });

  const addConsultant = async () => {
    try {
      consultantSchema.parse({ name: newConsultant });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase.from("consultants").insert({ name: newConsultant, company_id: companyId });
    if (error) {
      toast.error("Erro ao adicionar consultor");
      return;
    }

    toast.success("Consultor adicionado");
    setNewConsultant("");
    refetch();
  };

  const startEdit = (consultant: { id: string; name: string }) => {
    setEditingId(consultant.id);
    setEditData(consultant.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData("");
  };

  const saveEdit = async () => {
    if (!editingId) return;

    try {
      consultantSchema.parse({ name: editData });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase
      .from("consultants")
      .update({ name: editData })
      .eq("id", editingId);

    if (error) {
      toast.error("Erro ao atualizar consultor");
      return;
    }

    toast.success("Consultor atualizado");
    setEditingId(null);
    setEditData("");
    refetch();
  };

  const deleteConsultant = async (id: string) => {
    const { error } = await supabase.from("consultants").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir consultor");
      return;
    }
    toast.success("Consultor excluído");
    refetch();
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Adicionar Consultor</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input
              value={newConsultant}
              onChange={(e) => setNewConsultant(e.target.value)}
              placeholder="Nome do consultor"
            />
          </div>
          <div className="flex items-end">
            <Button onClick={addConsultant} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Adicionar
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Consultores Cadastrados</h2>
        <div className="space-y-2">
          {consultants.map((consultant) => (
            <div key={consultant.id} className="flex items-center justify-between p-3 border border-border rounded">
              {editingId === consultant.id ? (
                <Input
                  value={editData}
                  onChange={(e) => setEditData(e.target.value)}
                  className="flex-1 mr-4"
                />
              ) : (
                <span className="font-medium">{consultant.name}</span>
              )}
              <div className="flex gap-2">
                {editingId === consultant.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={saveEdit}>
                      <Check className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={cancelEdit}>
                      <X className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(consultant)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deleteConsultant(consultant.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const PaymentMethodsSettings = () => {
  const { companyId } = useCompany();
  const [newPayment, setNewPayment] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState("");

  const { data: payments = [], refetch } = useQuery({
    queryKey: ["payment_methods", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_methods").select("*").eq("company_id", companyId).order("name");
      if (error) throw error;
      return data;
    },
  });

  const addPayment = async () => {
    try {
      paymentMethodSchema.parse({ name: newPayment });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase.from("payment_methods").insert({ name: newPayment, company_id: companyId });
    if (error) {
      toast.error("Erro ao adicionar forma de pagamento");
      return;
    }

    toast.success("Forma de pagamento adicionada");
    setNewPayment("");
    refetch();
  };

  const startEdit = (payment: { id: string; name: string }) => {
    setEditingId(payment.id);
    setEditData(payment.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData("");
  };

  const saveEdit = async () => {
    if (!editingId) return;

    try {
      paymentMethodSchema.parse({ name: editData });
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.errors[0].message);
      }
      return;
    }

    const { error } = await supabase
      .from("payment_methods")
      .update({ name: editData })
      .eq("id", editingId);

    if (error) {
      toast.error("Erro ao atualizar forma de pagamento");
      return;
    }

    toast.success("Forma de pagamento atualizada");
    setEditingId(null);
    setEditData("");
    refetch();
  };

  const deletePayment = async (id: string) => {
    const { error } = await supabase.from("payment_methods").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir forma de pagamento");
      return;
    }
    toast.success("Forma de pagamento excluída");
    refetch();
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Adicionar Forma de Pagamento</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input
              value={newPayment}
              onChange={(e) => setNewPayment(e.target.value)}
              placeholder="Ex: PIX"
            />
          </div>
          <div className="flex items-end">
            <Button onClick={addPayment} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Adicionar
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Formas de Pagamento Cadastradas</h2>
        <div className="space-y-2">
          {payments.map((payment) => (
            <div key={payment.id} className="flex items-center justify-between p-3 border border-border rounded">
              {editingId === payment.id ? (
                <Input
                  value={editData}
                  onChange={(e) => setEditData(e.target.value)}
                  className="flex-1 mr-4"
                />
              ) : (
                <span className="font-medium">{payment.name}</span>
              )}
              <div className="flex gap-2">
                {editingId === payment.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={saveEdit}>
                      <Check className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={cancelEdit}>
                      <X className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(payment)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => deletePayment(payment.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const ExtraInfosSettings = () => {
  const { companyId } = useCompany();
  const [newInfo, setNewInfo] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editData, setEditData] = useState("");

  const { data: infos = [], refetch } = useQuery({
    queryKey: ["expedition_infos", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("expedition_infos")
        .select("*")
        .eq("company_id", companyId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const addInfo = async () => {
    const name = newInfo.trim();
    if (name.length < 2) {
      toast.error("Informe um nome válido");
      return;
    }
    const { error } = await supabase.from("expedition_infos").insert({ name, company_id: companyId });
    if (error) {
      toast.error("Erro ao adicionar opção");
      return;
    }
    toast.success("Opção adicionada");
    setNewInfo("");
    refetch();
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const name = editData.trim();
    if (name.length < 2) {
      toast.error("Informe um nome válido");
      return;
    }
    const { error } = await supabase.from("expedition_infos").update({ name }).eq("id", editingId);
    if (error) {
      toast.error("Erro ao atualizar opção");
      return;
    }
    toast.success("Opção atualizada");
    setEditingId(null);
    setEditData("");
    refetch();
  };

  const deleteInfo = async (id: string) => {
    const { error } = await supabase.from("expedition_infos").delete().eq("id", id);
    if (error) {
      toast.error("Erro ao excluir opção");
      return;
    }
    toast.success("Opção excluída");
    refetch();
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-1">Adicionar Informação Adicional</h2>
        <p className="text-xs text-muted-foreground mb-4">
          Opções que o comercial e a expedição podem marcar no card do pedido (ex.: ROTA, VEM BUSCAR,
          TRANSPORTADORA).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input
              value={newInfo}
              onChange={(e) => setNewInfo(e.target.value)}
              placeholder="Ex: ROTA"
            />
          </div>
          <div className="flex items-end">
            <Button onClick={addInfo} className="w-full">
              <Plus className="w-4 h-4 mr-2" />
              Adicionar
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-6 bg-card border-border">
        <h2 className="text-xl font-bold text-primary mb-4">Opções Cadastradas</h2>
        <div className="space-y-2">
          {infos.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma opção cadastrada.</p>
          )}
          {infos.map((info) => (
            <div key={info.id} className="flex items-center justify-between p-3 border border-border rounded">
              {editingId === info.id ? (
                <Input
                  value={editData}
                  onChange={(e) => setEditData(e.target.value)}
                  className="flex-1 mr-4"
                />
              ) : (
                <span className="font-medium">{info.name}</span>
              )}
              <div className="flex gap-2">
                {editingId === info.id ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={saveEdit}>
                      <Check className="w-4 h-4 text-green-500" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setEditData(""); }}>
                      <X className="w-4 h-4 text-muted-foreground" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => { setEditingId(info.id); setEditData(info.name); }}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => deleteInfo(info.id)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

const SENDER_FIELDS: { key: string; label: string; placeholder: string }[] = [
  { key: "legal_name", label: "Razão social", placeholder: "Ex: Uniprint Distribuidora LTDA" },
  { key: "cnpj", label: "CNPJ", placeholder: "00.000.000/0000-00" },
  { key: "address", label: "Endereço", placeholder: "Av. São Sebastião, 311" },
  { key: "neighborhood", label: "Bairro", placeholder: "Cambará" },
  { key: "city", label: "Cidade", placeholder: "Boa Vista" },
  { key: "state", label: "UF", placeholder: "RR" },
  { key: "cep", label: "CEP", placeholder: "69313-438" },
  { key: "phone", label: "Telefone", placeholder: "(95) 0000-0000" },
];

const SenderSettings = () => {
  const { companyId } = useCompany();
  const { isAdmin } = useAuth();
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ["company-sender", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("legal_name, cnpj, address, neighborhood, city, state, cep, phone")
        .eq("id", companyId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!data) return;
    const initial: Record<string, string> = {};
    SENDER_FIELDS.forEach((f) => (initial[f.key] = ((data as any)[f.key] as string) || ""));
    setForm(initial);
  }, [data]);

  const save = async () => {
    setSaving(true);
    const payload: Record<string, string | null> = {};
    SENDER_FIELDS.forEach((f) => (payload[f.key] = form[f.key]?.trim() || null));
    const { error } = await supabase.from("companies").update(payload).eq("id", companyId);
    setSaving(false);
    if (error) {
      toast.error("Não foi possível salvar os dados da empresa.");
      return;
    }
    toast.success("Dados da etiqueta salvos!");
    refetch();
  };

  return (
    <Card className="p-6 bg-card border-border">
      <h2 className="text-xl font-bold text-primary mb-1">Dados da empresa (etiqueta)</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Usados como remetente nas etiquetas de volume (100x50 mm).
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {SENDER_FIELDS.map((f) => (
          <div key={f.key} className="space-y-2">
            <Label>{f.label}</Label>
            <Input
              value={form[f.key] || ""}
              disabled={!isAdmin}
              placeholder={f.placeholder}
              onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      {isAdmin && (
        <Button className="mt-4" onClick={save} disabled={saving}>
          {saving ? "Salvando..." : "Salvar dados"}
        </Button>
      )}
    </Card>
  );
};

export default Settings;
