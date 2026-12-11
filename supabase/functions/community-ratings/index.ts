import {createClient} from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {status, headers: {...corsHeaders, "Content-Type": "application/json"}});
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", {headers: corsHeaders});
  if (request.method !== "POST") return jsonResponse({error: "Method not allowed."}, 405);

  const accessToken = request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonResponse({error: "Sign in to view community ratings."}, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return jsonResponse({error: "Community ratings are not configured."}, 500);

  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {auth: {autoRefreshToken: false, persistSession: false}});
    const {data: {user}, error: userError} = await admin.auth.getUser(accessToken);
    if (userError || !user) return jsonResponse({error: "Your session is invalid or expired. Sign in again."}, 401);

    const body = await request.json();
    const kind = body?.kind;
    const entityId = String(body?.entityId || "").trim();
    if (!entityId || !["release", "artist"].includes(kind)) return jsonResponse({error: "Choose a valid release or artist."}, 400);

    const {data, error} = await admin.rpc("side_a_community_ratings_for_user", {
      requested_user_id: user.id,
      requested_release_ids: kind === "release" ? [entityId] : [],
      requested_artist_ids: kind === "artist" ? [entityId] : [],
    });
    if (error) throw error;
    return jsonResponse(data || {releases: {}, artists: {}});
  } catch (error) {
    return jsonResponse({error: error instanceof Error ? error.message : "Could not load community ratings."}, 500);
  }
});
