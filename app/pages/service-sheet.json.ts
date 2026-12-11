import { SERVICE_SHEET } from "../../lib/serviceSheet";

export const prerender = true;

export async function etagFor(body: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

export async function GET(): Promise<Response> {
  const body = JSON.stringify(SERVICE_SHEET);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      ETag: `"${await etagFor(body)}"`,
    },
  });
}
