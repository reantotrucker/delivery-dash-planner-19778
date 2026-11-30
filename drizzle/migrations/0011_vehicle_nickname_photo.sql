ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS apelido text;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS foto_url text;

CREATE POLICY "Admins can upload vehicle photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vehicle-photos' AND (select public.has_role((select auth.uid()), 'admin')));

CREATE POLICY "Admins can update vehicle photos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'vehicle-photos' AND (select public.has_role((select auth.uid()), 'admin')));

CREATE POLICY "Admins can delete vehicle photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'vehicle-photos' AND (select public.has_role((select auth.uid()), 'admin')));