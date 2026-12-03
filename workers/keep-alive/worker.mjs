// Keep-alive for the free-plan Supabase project (ADR 0018, decision 2).
//
// A daily cron trigger sends one PostgREST request with the publishable key, so the
// project shouldn't reach 7 days of low activity. anon has no grants on any table, so
// Postgres answers "permission denied" (code 42501). That answer proves the request
// reached Postgres, so it counts as success. A 200 means anon can read a table, so it
// fails loudly. Whether a denied query counts as activity is unverified (ADR 0018 follow-up).
//
// Deployed by pasting this file into the Cloudflare dashboard (docs/runbook.md).
// Keep it free of imports. Never log the key or the response body.

// A secret key (sb_secret_...) or a legacy service_role JWT must never be used here (CLAUDE.md rule 8).
function isSecretKey(key) {
  if (key.startsWith("sb_secret_")) return true;
  try {
    const payload = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "service_role";
  } catch {
    return false;
  }
}

export async function keepAlive(env, fetchFn = fetch) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("keep-alive: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set");
  }
  if (isSecretKey(key)) {
    throw new Error("keep-alive: SUPABASE_PUBLISHABLE_KEY is a secret or service_role key: replace it with the publishable key");
  }

  let response;
  try {
    response = await fetchFn(`${url.replace(/\/+$/, "")}/rest/v1/firms?select=id&limit=1`, {
      method: "GET",
      headers: { apikey: key },
    });
  } catch {
    throw new Error("keep-alive: request failed (network)");
  }

  const { status } = response;
  if (status === 200) {
    throw new Error("keep-alive: anon can read public.firms, or the key isn't the publishable key: check the key, then the grants");
  }
  let code;
  try {
    code = (await response.json()).code;
  } catch {
    code = undefined;
  }
  if ((status === 401 || status === 403) && code === "42501") {
    console.log(`keep-alive ok: ${status} 42501`);
    return;
  }
  throw new Error(`keep-alive: unexpected response ${status}`);
}

export default {
  async scheduled(controller, env) {
    await keepAlive(env);
  },
};
