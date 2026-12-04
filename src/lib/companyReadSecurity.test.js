import { test, expect } from "bun:test";
import { createClient } from "@supabase/supabase-js";

// Integration regression: supply a signed-in account without company memberships.
// Credentials are provided by the test runner, never saved in the repository.
const enabled = Boolean(process.env.SECURITY_TEST_TOKEN);
const client = enabled ? createClient(process.env.SECURITY_TEST_URL, process.env.SECURITY_TEST_ANON_KEY, {
  global: { headers: { Authorization: `Bearer ${process.env.SECURITY_TEST_TOKEN}` } },
  auth: { persistSession: false, autoRefreshToken: false },
}) : null;

for (const table of ["drivers", "consultants", "payment_methods", "vehicles", "omie_cache"]) {
  test.skipIf(!enabled)(`signed-in account without a company cannot read ${table}`, async () => {
    if (!client) throw new Error("Missing security test credentials");
    const memberships = await client.from("user_companies").select("company_id");
    expect(memberships.error).toBeNull();
    expect(memberships.data).toEqual([]);
    const result = await client.from(table).select("*").limit(1);
    expect(result.error).toBeNull();
    expect(result.data).toEqual([]);
  });
}

test.skipIf(!enabled)("account without a company cannot sign a real vehicle photo", async () => {
  if (!client || !process.env.SECURITY_TEST_PHOTO_PATH) throw new Error("Missing photo security test input");
  const result = await client.storage.from("vehicle-photos").createSignedUrl(process.env.SECURITY_TEST_PHOTO_PATH, 60);
  expect(result.data).toBeNull();
  expect(result.error).not.toBeNull();
});