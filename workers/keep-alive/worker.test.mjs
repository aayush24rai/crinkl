import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import worker, { keepAlive } from "./worker.mjs";

const KEY = "test-publishable-key";
const ENV = { SUPABASE_URL: "https://pilot-test.supabase.co", SUPABASE_PUBLISHABLE_KEY: KEY };
const FIRMS_URL = "https://pilot-test.supabase.co/rest/v1/firms?select=id&limit=1";

function reply(status, body) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return mock.fn(async () => new Response(text, { status }));
}

// A fake JWT with only a role claim, base64url-encoded like Supabase's legacy keys.
const jwt = (role) => `e30.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;

const denied = (status = 401) =>
  reply(status, { code: "42501", message: "permission denied for table firms" });

let logs;
beforeEach(() => {
  logs = [];
  for (const name of ["log", "info", "warn", "error"]) {
    mock.method(console, name, (...args) => logs.push(args.join(" ")));
  }
});
afterEach(() => mock.restoreAll());

describe("keepAlive", () => {
  test("sends one GET to firms with only the apikey header", async () => {
    const fetchFn = denied();
    await keepAlive(ENV, fetchFn);
    assert.equal(fetchFn.mock.callCount(), 1);
    const [url, init] = fetchFn.mock.calls[0].arguments;
    assert.equal(url, FIRMS_URL);
    assert.equal(init.method, "GET");
    assert.deepEqual(init.headers, { apikey: KEY });
    assert.equal(init.body, undefined);
  });

  test("strips a trailing slash from the URL", async () => {
    const fetchFn = denied();
    await keepAlive({ ...ENV, SUPABASE_URL: `${ENV.SUPABASE_URL}/` }, fetchFn);
    assert.equal(fetchFn.mock.calls[0].arguments[0], FIRMS_URL);
  });

  test("401 with 42501 succeeds and logs one line", async () => {
    await keepAlive(ENV, denied(401));
    assert.deepEqual(logs, ["keep-alive ok: 401 42501"]);
  });

  test("403 with 42501 succeeds", async () => {
    await keepAlive(ENV, denied(403));
    assert.deepEqual(logs, ["keep-alive ok: 403 42501"]);
  });

  test("200 throws: anon can read a table", async () => {
    await assert.rejects(keepAlive(ENV, reply(200, [])), /anon can read public\.firms, or the key isn't the publishable key/);
  });

  test("401 with another code throws", async () => {
    await assert.rejects(keepAlive(ENV, reply(401, { code: "PGRST301" })), /unexpected response 401/);
  });

  test("5xx throws", async () => {
    await assert.rejects(keepAlive(ENV, reply(503, { code: "42501" })), /unexpected response 503/);
  });

  test("540 (paused project) throws", async () => {
    await assert.rejects(keepAlive(ENV, reply(540, "Project paused")), /unexpected response 540/);
  });

  test("a body that isn't JSON throws", async () => {
    await assert.rejects(keepAlive(ENV, reply(401, "<html>denied</html>")), /unexpected response 401/);
  });

  test("a network error throws", async () => {
    const fetchFn = mock.fn(async () => {
      throw new TypeError(`fetch failed for ${KEY}`);
    });
    await assert.rejects(keepAlive(ENV, fetchFn), /request failed \(network\)/);
  });

  test("a missing URL or key throws before any fetch", async () => {
    for (const env of [{ ...ENV, SUPABASE_URL: "" }, { ...ENV, SUPABASE_PUBLISHABLE_KEY: undefined }, {}]) {
      const fetchFn = denied();
      await assert.rejects(keepAlive(env, fetchFn), /must be set/);
      assert.equal(fetchFn.mock.callCount(), 0);
    }
  });

  test("a secret or service_role key is refused before any fetch", async () => {
    for (const key of ["sb_secret_test", jwt("service_role")]) {
      const fetchFn = denied();
      const error = await keepAlive({ ...ENV, SUPABASE_PUBLISHABLE_KEY: key }, fetchFn).catch((e) => e);
      assert.match(error.message, /is a secret or service_role key/);
      assert.ok(!error.message.includes(key));
      assert.equal(fetchFn.mock.callCount(), 0);
    }
  });

  test("a legacy anon JWT is accepted", async () => {
    const fetchFn = denied();
    await keepAlive({ ...ENV, SUPABASE_PUBLISHABLE_KEY: jwt("anon") }, fetchFn);
    assert.equal(fetchFn.mock.callCount(), 1);
  });

  test("no error message or log line contains the key", async () => {
    const messages = [];
    const failing = [
      reply(200, []),
      reply(401, { code: "x", message: KEY }),
      reply(540, KEY),
      mock.fn(async () => {
        throw new Error(KEY);
      }),
    ];
    for (const fetchFn of failing) {
      await keepAlive(ENV, fetchFn).catch((error) => messages.push(error.message));
    }
    await keepAlive(ENV, denied());
    assert.equal(messages.length, failing.length);
    for (const line of [...messages, ...logs]) {
      assert.ok(!line.includes(KEY), `leaked key in: ${line}`);
    }
  });
});

describe("scheduled", () => {
  test("calls through to the request", async (t) => {
    const fetchFn = denied();
    t.mock.method(globalThis, "fetch", fetchFn);
    await worker.scheduled({}, ENV, {});
    assert.equal(fetchFn.mock.callCount(), 1);
    assert.equal(fetchFn.mock.calls[0].arguments[0], FIRMS_URL);
  });

  test("rejects when the request fails", async (t) => {
    t.mock.method(globalThis, "fetch", reply(540, "paused"));
    await assert.rejects(worker.scheduled({}, ENV, {}), /unexpected response 540/);
  });
});
