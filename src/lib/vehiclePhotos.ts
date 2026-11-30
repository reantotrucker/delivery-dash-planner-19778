import { supabase } from "@/integrations/supabase/client";

export const VEHICLE_PHOTO_BUCKET = "vehicle-photos";
export const SIGNED_URL_TTL_S = 60 * 60;

/** Envia a foto do veículo para o armazenamento privado e devolve o caminho salvo em `foto_url`. */
export async function uploadVehiclePhoto(companyId: string, vehicleId: string, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${companyId}/${vehicleId}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(VEHICLE_PHOTO_BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return path;
}

export async function removeVehiclePhoto(path?: string | null) {
  if (!path) return;
  await supabase.storage.from(VEHICLE_PHOTO_BUCKET).remove([path]);
}

