import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

async function listFilesRecursively(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  prefix: string,
): Promise<string[]> {
  const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw new Error(`Could not list ${bucket} files: ${error.message}`);
  const files: string[] = [];
  for (const item of data ?? []) {
    const path = `${prefix}/${item.name}`;
    if (item.id) files.push(path);
    else files.push(...await listFilesRecursively(admin, bucket, path));
  }
  return files;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed." });

  const authorization = req.headers.get("Authorization");
  if (!authorization) return reply(401, { error: "Sign in before deleting your account." });

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKeys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  const anonKey = publishableKeys ? JSON.parse(publishableKeys).default : Deno.env.get("SUPABASE_ANON_KEY");
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  const serviceKey = secretKeys ? JSON.parse(secretKeys).default : Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(500, { error: "Server authentication is not configured." });

  const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await callerClient.auth.getUser();
  if (authError || !user) return reply(401, { error: "Your session could not be verified. Sign in again." });

  const admin = createClient(url, serviceKey);
  try {
    // Existing uploads are stored under the account's UUID folder. Walk nested
    // folders and clean all three media buckets before deleting the auth user.
    for (const bucket of ["gist-audio", "gist-media", "profile-media"]) {
      const paths = await listFilesRecursively(admin, bucket, user.id);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
        if (error) throw new Error(`Could not remove ${bucket} files: ${error.message}`);
      }
    }

    const { error: deletionError } = await admin.auth.admin.deleteUser(user.id);
    if (deletionError) throw new Error("Account deletion could not be completed: " + deletionError.message);
    return reply(200, { ok: true });
  } catch (error) {
    return reply(500, { error: error instanceof Error ? error.message : "Account deletion failed." });
  }
});
