CREATE POLICY "Signed-in users can view vehicle photos" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'vehicle-photos');

COMMENT ON COLUMN public.vehicles.foto_url IS 'Storage path in the private vehicle-photos bucket; the app turns it into a signed URL.';