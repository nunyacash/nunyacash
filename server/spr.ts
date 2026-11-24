// Helius's mainnet Ring gateway (/v1/spr) speaks a slightly different dialect
// than @heliuslabs/zolana 0.8.0-alpha expects for its paginated methods:
//   gateway: { data: [{ slot, signature, events | outputs: [...] }], paginationToken: "1:slot:sig" | null }
//   SDK:     { transactions | matches: [...flat], nextCursor?: base64 }
// and request `cursor` (base64) <-> gateway `paginationToken` (plain string).
// These two functions translate in both directions. Everything else passes through.

type Json = any;

// Gateway tokens are plain ASCII ("1:<slot>:<signature>"), so btoa/atob are enough.
const b64encode = (s: string) => btoa(s);
const b64decode = (s: string) => atob(s);

/** Drops null-valued keys (the SDK treats optional fields as absent, not null). */
function dropNulls(v: Json): Json {
  if (Array.isArray(v)) return v.map(dropNulls);
  if (v && typeof v === "object") {
    const out: Json = {};
    for (const [k, x] of Object.entries(v)) if (x !== null) out[k] = dropNulls(x);
    return out;
  }
  return v;
}

export function translateRequest(body: Json): Json {
  const calls = Array.isArray(body) ? body : [body];
  for (const c of calls) {
    const p = c?.params;
    if (p && typeof p === "object" && !Array.isArray(p) && typeof p.cursor === "string") {
      try { p.paginationToken = b64decode(p.cursor); } catch { p.paginationToken = p.cursor; }
      delete p.cursor;
    }
  }
  return body;
}

function translateResult(method: string, r: Json): Json {
  if (!r || typeof r !== "object" || !Array.isArray(r.data) || !("paginationToken" in r)) return r;
  const out: Json = { context: r.context };
  if (r.outputTreeId !== undefined && r.outputTreeId !== null) out.outputTreeId = r.outputTreeId;
  const flat = (key: string) => r.data.flatMap((item: Json) => (Array.isArray(item?.[key]) ? item[key] : [])).map(dropNulls);
  if (method === "getEncryptedUtxosByTags") out.matches = flat("outputs");
  else out.transactions = flat("events");
  if (typeof r.paginationToken === "string" && r.paginationToken) out.nextCursor = b64encode(r.paginationToken);
  return out;
}

export function translateResponse(requestBody: Json, responseBody: Json): Json {
  const reqs = Array.isArray(requestBody) ? requestBody : [requestBody];
  const methodOf = (id: unknown) => reqs.find((q) => q?.id === id)?.method ?? reqs[0]?.method ?? "";
  const fix = (res: Json) => (res && "result" in res ? { ...res, result: translateResult(methodOf(res.id), res.result) } : res);
  return Array.isArray(responseBody) ? responseBody.map(fix) : fix(responseBody);
}
