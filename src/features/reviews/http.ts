import { createHash, randomBytes } from "node:crypto";

const OWNER_COOKIE = "bingo-review-owner";
type ReviewOwner = { hash: string; cookie?: string };

export function reviewOwner(request: Request): ReviewOwner {
  const saved = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${OWNER_COOKIE}=`))
    ?.slice(OWNER_COOKIE.length + 1);
  const known = saved && /^[a-f0-9]{64}$/.test(saved);
  const token = known ? saved : randomBytes(32).toString("hex");
  return {
    hash: createHash("sha256").update(token).digest("hex"),
    ...(!known
      ? {
          cookie: `${OWNER_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/api/reviews; Max-Age=31536000${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`,
        }
      : {}),
  };
}

export function reviewResponse(
  data: unknown,
  owner: ReviewOwner,
  status = 200,
) {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (owner.cookie) headers["Set-Cookie"] = owner.cookie;
  return Response.json(data, { status, headers });
}

export async function reviewBody(
  request: Request,
): Promise<unknown | Response> {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return Response.json({ error: "Solicitud no permitida." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json"))
    return Response.json({ error: "Formato no válido." }, { status: 415 });
  const reader = request.body?.getReader();
  if (!reader)
    return Response.json({ error: "Datos no válidos." }, { status: 400 });
  const decoder = new TextDecoder();
  let body = "";
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return Response.json(
          { error: "El comentario es demasiado largo." },
          { status: 413 },
        );
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return Response.json(
      { error: "No se pudo recibir el comentario." },
      { status: 400 },
    );
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(body);
  } catch {
    return Response.json({ error: "Datos no válidos." }, { status: 400 });
  }
}
