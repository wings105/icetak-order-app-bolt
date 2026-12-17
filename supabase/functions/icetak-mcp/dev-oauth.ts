// Isolated OAuth resource for clients without custom bearer configuration.
// DCR registers a public client, never an agent. The consent form accepts only
// a separately enrolled engineering credential, never a staff or owner login.
import { ORIGIN, random, sha } from "./protocol.ts";
import { checkConsent, consentCookie, createConsent } from "./consent.ts";
import { handleEngineering, isEngineeringBearer } from "./engineering.ts";
import type { Dict } from "./dev-providers.ts";

const issuer = ORIGIN + "/developer", resource = issuer + "/mcp", scope = "engineering:work";
const metadata = "/.well-known/oauth-protected-resource/developer/mcp";
const authorize = ORIGIN + "/authorize?developer=1";
const headers = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
const json = (v: unknown, status = 200) => Response.json(v, { status, headers });
const unauthorized = () =>
  Response.json({ error: "unauthorized" }, {
    status: 401,
    headers: {
      ...headers,
      "www-authenticate": 'Bearer resource_metadata="' + ORIGIN + metadata + '", scope="' + scope + '"',
    },
  });
const safe = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const callback = (v: string) =>
  v === "https://chatgpt.com/connector_platform_oauth_redirect" ||
  /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]{1,128}$/.test(v) ||
  v === "https://claude.ai/api/mcp/auth_callback";
const encoder = new TextEncoder();
async function clientId(nonce: string, redirect: string, secret: string) {
  if (!secret) throw Error("not configured");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode("icetak-developer-client-v1:" + nonce + ":" + redirect),
  );
  return "dev_" + nonce + "_" + [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function body(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw Error("body required");
  let size = 0, value = "";
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value: part } = await reader.read();
    if (done) return value + decoder.decode();
    size += part.byteLength;
    if (size > 16384) {
      await reader.cancel();
      throw Error("body too large");
    }
    value += decoder.decode(part, { stream: true });
  }
}
type DB = (path: string, body?: unknown) => Promise<any>;
export function isDevPath(path: string, url: URL) {
  return path.startsWith("/developer/") || path === metadata ||
    path === "/.well-known/oauth-authorization-server/developer" ||
    (path === "/authorize" && url.searchParams.get("developer") === "1");
}
export async function development(req: Request, path: string, db: DB, secret: string): Promise<Response> {
  const session = (action: string, data: Dict) =>
    db("rpc/icetak_engineering_session", { p_action: action, p_data: data });
  const origin = req.headers.get("origin");
  if (path === "/developer/mcp") {
    if (isEngineeringBearer(req)) return handleEngineering(req, db);
    const access = req.headers.get("authorization")?.match(/^Bearer (devat_[a-f0-9]{64})$/)?.[1];
    if (!access) return unauthorized();
    try {
      const { grant_hash } = await session("resolve", { hash: await sha(access) });
      if (!/^[a-f0-9]{64}$/.test(grant_hash)) return unauthorized();
      return await handleEngineering(req, db, grant_hash);
    } catch {
      return unauthorized();
    }
  }
  try {
    if (req.method === "GET" && path === metadata) {
      return json({ resource, authorization_servers: [issuer], scopes_supported: [scope] });
    }
    if (
      req.method === "GET" &&
      [
        "/.well-known/oauth-authorization-server/developer",
        "/developer/.well-known/oauth-authorization-server",
      ].includes(path)
    ) {
      return json({
        issuer,
        authorization_endpoint: authorize,
        registration_endpoint: issuer + "/register",
        token_endpoint: issuer + "/token",
        revocation_endpoint: issuer + "/revoke",
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        token_endpoint_auth_methods_supported: ["none"],
        code_challenge_methods_supported: ["S256"],
        scopes_supported: [scope],
        authorization_response_iss_parameter_supported: true,
      });
    }
    if (req.method === "POST" && path === "/developer/register") {
      const input = JSON.parse(await body(req)), uris = input.redirect_uris;
      if (!Array.isArray(uris) || uris.length !== 1 || typeof uris[0] !== "string" || !callback(uris[0])) {
        return json({ error: "invalid_redirect_uri" }, 400);
      }
      return json({
        client_id: await clientId(random(), uris[0], secret),
        redirect_uris: uris,
        token_endpoint_auth_method: "none",
        response_types: ["code"],
        grant_types: ["authorization_code", "refresh_token"],
        scope,
      }, 201);
    }
    if (!["GET", "POST"].includes(req.method)) return json({ error: "invalid_request" }, 405);
    if (
      req.method === "POST" &&
      !req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")
    ) return json({ error: "invalid_request" }, 400);
    const q = req.method === "POST" ? new URLSearchParams(await body(req)) : new URL(req.url).searchParams;
    const value = (k: string) => q.get(k) || "";
    if (
      [...q.keys()].some((k) => q.getAll(k).length > 1) || [...q.keys()].length > 30 ||
      (value("resource") && value("resource") !== resource) || (value("scope") && value("scope") !== scope)
    ) return json({ error: "invalid_target" }, 400);
    const client = value("client_id"), redirect = value("redirect_uri"), challenge = value("code_challenge");
    if (!/^dev_[a-f0-9]{64}_[a-f0-9]{64}$/.test(client)) return json({ error: "invalid_client" }, 400);
    if (path === "/authorize") {
      if (
        !callback(redirect) || client !== await clientId(client.split("_")[1], redirect, secret) ||
        value("response_type") !== "code" ||
        value("code_challenge_method") !== "S256" || !/^[-_a-zA-Z0-9]{43}$/.test(challenge) ||
        !value("state") || value("state").length > 2048
      ) {
        return json({ error: "invalid_request" }, 400);
      }
      if (req.method === "GET") {
        const csrf = await createConsent(q, secret);
        const hidden = [
          "client_id",
          "redirect_uri",
          "code_challenge",
          "code_challenge_method",
          "response_type",
          "state",
          "scope",
          "resource",
        ]
          .map((k) => '<input type="hidden" name="' + k + '" value="' + safe(value(k)) + '">').join("");
        return new Response(
          '<!doctype html><html lang="ms"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
            '<title>iCetak Developer</title><body style="font:17px system-ui;max-width:490px;margin:60px auto;padding:20px"><h1>Sambungkan agent engineering</h1>' +
            "<p>Benarkan " + safe(new URL(redirect).hostname) +
            " mengakses skop kerja agent yang didaftarkan dalam Roi Manager. Tiada akses order, WhatsApp atau kelulusan deploy.</p>" +
            "<p>Teruskan hanya jika anda memulakan sambungan ini. Gunakan token berasingan untuk setiap agent.</p>" +
            '<form method="post" action="/authorize?developer=1">' + hidden +
            '<input type="hidden" name="_csrf" value="' + csrf + '">' +
            '<label>Token engineering<br><input name="credential" type="password" required autocomplete="off" pattern="eng_[0-9a-f]{64}"></label>' +
            "<p><button>Benarkan sambungan</button></p></form></body></html>",
          {
            headers: {
              ...headers,
              "content-type": "text/html; charset=utf-8",
              "set-cookie": consentCookie(csrf),
              "content-security-policy":
                "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://chatgpt.com https://claude.ai; frame-ancestors 'none'; base-uri 'none'",
            },
          },
        );
      }
      if (
        (origin && origin !== "null" && origin !== ORIGIN) ||
        !(await checkConsent(q, req.headers.get("cookie") || "", secret)).ok ||
        !/^eng_[a-f0-9]{64}$/.test(value("credential"))
      ) return json({ error: "access_denied" }, 403);
      const code = random();
      await session("issue", {
        hash: await sha(value("credential")),
        client,
        redirect,
        challenge,
        code_hash: await sha(code),
      });
      const to = new URL(redirect);
      to.searchParams.set("code", code);
      to.searchParams.set("state", value("state"));
      to.searchParams.set("iss", issuer);
      return new Response(null, {
        status: 302,
        headers: { ...headers, location: to.href, "set-cookie": consentCookie(value("_csrf"), true) },
      });
    }
    if (req.method === "POST" && path === "/developer/revoke") {
      await session("revoke", { client, hash: await sha(value("token")) }).catch(() => null);
      return json({});
    }
    if (req.method === "POST" && path === "/developer/token") {
      const grant = value("grant_type"), verifier = value("code_verifier");
      const access = "devat_" + random(), refresh = "devrt_" + random();
      const data: Dict = { client, access_hash: await sha(access), refresh_hash: await sha(refresh) };
      if (
        grant === "authorization_code" && /^[-._~A-Za-z0-9]{43,128}$/.test(verifier) && callback(redirect)
      ) {
        data.redirect = redirect;
        data.hash = await sha(value("code"));
        data.challenge = btoa(
          String.fromCharCode(
            ...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))),
          ),
        )
          .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      } else if (grant === "refresh_token" && /^devrt_[a-f0-9]{64}$/.test(value("refresh_token"))) {
        data.hash = await sha(value("refresh_token"));
      } else return json({ error: "invalid_grant" }, 400);
      const pair = await session(grant === "authorization_code" ? "code" : "refresh", data);
      if (!Number.isInteger(pair.expires_in) || pair.expires_in < 1) throw Error("invalid exchange");
      return json({
        access_token: access,
        refresh_token: refresh,
        token_type: "Bearer",
        scope,
        expires_in: pair.expires_in,
      });
    }
    return json({ error: "not_found" }, 404);
  } catch {
    return json({ error: path === "/authorize" ? "access_denied" : "invalid_grant" }, 400);
  }
}
