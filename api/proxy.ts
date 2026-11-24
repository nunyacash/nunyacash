// Vercel edge function. vercel.json rewrites every /api/* path here as ?__p=<path>.
import { handle } from "../server/proxy";

export const config = { runtime: "edge" };

export default async function proxy(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const p = url.searchParams.get("__p") ?? "";
  url.searchParams.delete("__p");
  url.searchParams.delete("path"); // Vercel can also append the matched :path param
  url.pathname = "/api/" + p.replace(/^\/+/, "");
  const forwarded = new Request(url, req);
  return handle(forwarded, process.env as Record<string, string>);
}
