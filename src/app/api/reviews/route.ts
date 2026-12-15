import { listReviews, saveReview } from "@/features/reviews/store";
import { validateReview } from "@/features/reviews/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(page) || page < 1)
    return Response.json({ error: "Página no válida." }, { status: 400 });
  try {
    return Response.json(await listReviews(page), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "No se pudieron cargar los comentarios. Inténtalo de nuevo." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  // Accept only JSON from this site; bound the stream before parsing it.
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
    return Response.json({ error: "Escribe un comentario." }, { status: 400 });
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
  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return Response.json({ error: "Datos no válidos." }, { status: 400 });
  }
  const checked = validateReview(input);
  if (typeof checked === "string")
    return Response.json({ error: checked }, { status: 400 });
  try {
    return Response.json(await saveReview(checked), {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "No se pudo guardar tu comentario. Inténtalo de nuevo." },
      { status: 503 },
    );
  }
}
