export const REVIEW_LIMITS = { name: 60, comment: 1000, pageSize: 5 } as const;

export type ReviewInput = { name: string; comment: string; rating: number };
export type Review = ReviewInput & {
  id: string;
  createdAt: string;
  canManage?: boolean;
};
export type ReviewPage = {
  items: Review[];
  total: number;
  average: number;
  page: number;
  pages: number;
};

export function validateReview(value: unknown): ReviewInput | string {
  if (!value || typeof value !== "object")
    return "Revisa los datos del comentario.";
  const input = value as Record<string, unknown>;
  if (input.name !== undefined && typeof input.name !== "string")
    return "El nombre no es válido.";
  const name = (input.name as string | undefined)?.trim() ?? "";
  if (name.length > REVIEW_LIMITS.name)
    return "El nombre debe tener como máximo 60 caracteres.";
  if (typeof input.comment !== "string" || !input.comment.trim())
    return "Escribe un comentario.";
  const comment = input.comment.trim();
  if (comment.length > REVIEW_LIMITS.comment)
    return "El comentario debe tener como máximo 1000 caracteres.";
  if (
    typeof input.rating !== "number" ||
    !Number.isInteger(input.rating) ||
    input.rating < 1 ||
    input.rating > 5
  )
    return "Elige una calificación de 1 a 5 estrellas.";
  return { name, comment, rating: input.rating };
}
