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

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceRoleKey || !anonKey) return jsonResponse({error: "Username authentication is not configured."}, 500);
  const service = createClient(supabaseUrl, serviceRoleKey, {auth: {autoRefreshToken: false, persistSession: false}});

  try {
    const body = await request.json();
    const action = body?.action;
    const username = String(body?.username || "").trim().toLowerCase();
    if (action === "create-account") {
      const email = typeof body?.email === "string" ? body.email.trim() : "";
      const password = body?.password;
      const playbackProvider = body?.playbackProvider === "apple" ? "apple" : body?.playbackProvider === "spotify" ? "spotify" : "";
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return jsonResponse({error: "Use a username with 3–20 letters, numbers, or underscores."}, 400);
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({error: "Enter a valid email address."}, 400);
      if (typeof password !== "string" || password.length < 8) return jsonResponse({error: "Use a password with at least 8 characters."}, 400);
      if (!playbackProvider) return jsonResponse({error: "Choose Spotify or Apple Music."}, 400);
      const {error} = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: false,
        user_metadata: {username, playback_provider: playbackProvider},
      });
      if (error) {
        if (/username|side_a_profiles|duplicate key|already exists/i.test(error.message)) {
          return jsonResponse({error: "That username may already be taken, or an account may already use that email."}, 409);
        }
        throw error;
      }
      return jsonResponse({success: true});
    }
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return action === "password-reset"
      ? jsonResponse({success: true})
      : jsonResponse({error: "Invalid username or password."}, 401);

    const {data: email, error: lookupError} = await service.rpc("side_a_email_for_username", {requested_username: username});
    if (lookupError) throw lookupError;

    const auth = createClient(supabaseUrl, anonKey, {auth: {autoRefreshToken: false, persistSession: false}});
    if (action === "password-reset") {
      if (email) {
        const redirectTo = typeof body?.redirectTo === "string" ? body.redirectTo : undefined;
        const {error} = await auth.auth.resetPasswordForEmail(email, redirectTo ? {redirectTo} : undefined);
        if (error) throw error;
      }
      return jsonResponse({success: true});
    }

    if (action !== "sign-in" || !email || typeof body?.password !== "string") {
      return jsonResponse({error: "Invalid username or password."}, 401);
    }
    const {data, error} = await auth.auth.signInWithPassword({email, password: body.password});
    if (error && /email_not_confirmed|email not confirmed/i.test(`${error.code || ""} ${error.message || ""}`)) {
      return jsonResponse({error: "email_not_confirmed", email}, 403);
    }
    if (error || !data.session) return jsonResponse({error: "Invalid username or password."}, 401);
    return jsonResponse({session: data.session});
  } catch (error) {
    return jsonResponse({error: error instanceof Error ? error.message : "Could not complete the account request."}, 500);
  }
});
