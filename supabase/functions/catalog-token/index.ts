const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodePem(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const binary = atob(body);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function makeAppleMusicToken(): Promise<{token: string; expiresIn: number}> {
  const teamId = Deno.env.get('APPLE_MUSIC_TEAM_ID');
  const keyId = Deno.env.get('APPLE_MUSIC_KEY_ID');
  const privateKey = Deno.env.get('APPLE_MUSIC_PRIVATE_KEY')?.replace(/\\n/g, '\n');
  if (!teamId || !keyId || !privateKey) throw new Error('Apple Music catalog credentials are not configured.');

  const now = Math.floor(Date.now() / 1000);
  const expiresIn = 60 * 60 * 24 * 150;
  const header = base64Url(encoder.encode(JSON.stringify({alg: 'ES256', kid: keyId, typ: 'JWT'})));
  const origins = (Deno.env.get('CATALOG_ALLOWED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean);
  const claims: Record<string, unknown> = {iss: teamId, iat: now, exp: now + expiresIn};
  if (origins.length) claims.origin = origins;
  const payload = base64Url(encoder.encode(JSON.stringify(claims)));
  const unsigned = `${header}.${payload}`;
  const key = await crypto.subtle.importKey('pkcs8', decodePem(privateKey), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, encoder.encode(unsigned));
  return {token: `${unsigned}.${base64Url(new Uint8Array(signature))}`, expiresIn};
}

function responseHeaders(origin: string | null): HeadersInit {
  const configured = (Deno.env.get('CATALOG_ALLOWED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean);
  const allowOrigin = configured.length ? (origin && configured.includes(origin) ? origin : configured[0]) : '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json'
  };
}

Deno.serve(async request => {
  const headers = responseHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response('ok', {headers});
  if (request.method !== 'POST') return new Response(JSON.stringify({error: 'Method not allowed.'}), {status: 405, headers});

  try {
    const body = await request.json();
    const provider = body?.provider;
    if (provider === 'spotify') {
      const clientId = Deno.env.get('SPOTIFY_CLIENT_ID');
      const clientSecret = Deno.env.get('SPOTIFY_CLIENT_SECRET');
      if (!clientId || !clientSecret) throw new Error('Spotify catalog credentials are not configured.');
      const credentials = btoa(`${clientId}:${clientSecret}`);
      const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {'Authorization': `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'grant_type=client_credentials'
      });
      const data = await response.json();
      if (!response.ok || !data.access_token) throw new Error('Spotify could not issue a catalog access token.');
      return new Response(JSON.stringify({token: data.access_token, expiresIn: data.expires_in}), {headers});
    }
    if (provider === 'apple') {
      return new Response(JSON.stringify(await makeAppleMusicToken()), {headers});
    }
    return new Response(JSON.stringify({error: 'Choose Spotify or Apple Music for token requests.'}), {status: 400, headers});
  } catch (error) {
    return new Response(JSON.stringify({error: error instanceof Error ? error.message : 'Could not create the catalog token.'}), {status: 500, headers});
  }
});
