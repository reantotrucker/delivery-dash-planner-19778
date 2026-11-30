import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { VEHICLE_PHOTO_BUCKET, SIGNED_URL_TTL_S } from "@/lib/vehiclePhotos";

/** Links temporários (assinados) das fotos, indexados pelo caminho salvo. */
export function useVehiclePhotoUrls(paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))].sort();
  return useQuery({
    queryKey: ["vehicle-photo-urls", list],
    enabled: list.length > 0,
    staleTime: (SIGNED_URL_TTL_S - 300) * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(VEHICLE_PHOTO_BUCKET).createSignedUrls(list, SIGNED_URL_TTL_S);
      if (error) throw error;
      const map: Record<string, string> = {};
      (data ?? []).forEach((d) => { if (d.path && d.signedUrl) map[d.path] = d.signedUrl; });
      return map;
    },
  });
}
