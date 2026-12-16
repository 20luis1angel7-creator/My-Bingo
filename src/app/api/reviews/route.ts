import {
  listReviews,
  saveReview,
  updateReview,
  deleteReview,
  ReviewStoreError,
} from "@/features/reviews/store";
import { validateReview } from "@/features/reviews/model";
import {
  reviewBody,
  reviewOwner,
  reviewResponse,
} from "@/features/reviews/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(page) || page < 1)
    return Response.json({ error: "Página no válida." }, { status: 400 });
  const owner = reviewOwner(request);
  try {
    return reviewResponse(await listReviews(page, owner.hash), owner);
  } catch {
    return Response.json(
      { error: "No se pudieron cargar los comentarios. Inténtalo de nuevo." },
      { status: 503 },
    );
  }
}

async function mutate(
  request: Request,
  operation: "create" | "edit" | "delete",
) {
  const body = await reviewBody(request);
  if (body instanceof Response) return body;
  const id =
    body &&
    typeof body === "object" &&
    "id" in body &&
    typeof body.id === "string"
      ? body.id
      : "";
  if (operation !== "create" && !id)
    return Response.json({ error: "Comentario no válido." }, { status: 400 });
  const checked = operation === "delete" ? null : validateReview(body);
  if (typeof checked === "string")
    return Response.json({ error: checked }, { status: 400 });
  const owner = reviewOwner(request);
  try {
    if (operation === "delete") {
      await deleteReview(id, owner.hash);
      return reviewResponse({ deleted: true }, owner);
    }
    const review =
      operation === "create"
        ? await saveReview(checked!, owner.hash)
        : await updateReview(id, checked!, owner.hash);
    return reviewResponse(review, owner, operation === "create" ? 201 : 200);
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof ReviewStoreError
            ? error.message
            : "No se pudo guardar el cambio. Inténtalo de nuevo.",
      },
      { status: error instanceof ReviewStoreError ? error.status : 503 },
    );
  }
}

export async function POST(request: Request) {
  return mutate(request, "create");
}
export async function PATCH(request: Request) {
  return mutate(request, "edit");
}
export async function DELETE(request: Request) {
  return mutate(request, "delete");
}
