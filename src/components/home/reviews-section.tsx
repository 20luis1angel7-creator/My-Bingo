"use client";

import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Pencil, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  REVIEW_LIMITS,
  validateReview,
  type ReviewPage,
  type Review,
} from "@/features/reviews/model";

const STARS = [1, 2, 3, 4, 5];
type ListState = { data: ReviewPage | null; loading: boolean; error: string };

async function sendChange(method: "POST" | "PATCH" | "DELETE", body: unknown) {
  const response = await fetch("/api/reviews", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("No se pudo conectar. Inténtalo de nuevo.");
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error ?? "No se pudo guardar el cambio.");
  }
}

export function ReviewsSection() {
  const [list, update] = useReducer(
    (state: ListState, next: Partial<ListState>) => ({ ...state, ...next }),
    { data: null, loading: true, error: "" },
  );
  const [page, setPage] = useState(1);
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState(0);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Review | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const confirmation = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const busy = sending || deleting;

  useEffect(() => {
    if (pendingDelete) confirmation.current?.showModal();
    else confirmation.current?.close();
  }, [pendingDelete]);

  function resetForm() {
    setEditing(null);
    setName("");
    setComment("");
    setRating(0);
    setError("");
  }

  function editReview(review: Review) {
    if (!review.canManage || submitting.current) return;
    setEditing(review.id);
    setName(review.name);
    setComment(review.comment);
    setRating(review.rating);
    setError("");
    setMessage("");
    form.current?.scrollIntoView({ block: "center" });
    textarea.current?.focus({ preventScroll: true });
  }

  async function confirmDelete() {
    if (!pendingDelete || submitting.current) return;
    submitting.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      await sendChange("DELETE", { id: pendingDelete.id });
      if (editing === pendingDelete.id) resetForm();
      setPendingDelete(null);
      setMessage("Comentario eliminado.");
      refresh();
    } catch (caught) {
      setDeleteError(
        caught instanceof Error
          ? caught.message
          : "No se pudo eliminar el comentario.",
      );
    } finally {
      submitting.current = false;
      setDeleting(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    update({ loading: true, error: "" });
    async function load() {
      try {
        const response = await fetch(`/api/reviews?page=${page}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const data: ReviewPage = await response.json();
        if (!controller.signal.aborted) update({ data, loading: false });
      } catch {
        if (!controller.signal.aborted)
          update({
            loading: false,
            error: "No se pudieron cargar los comentarios.",
          });
      }
    }
    void load();
    return () => controller.abort();
  }, [page, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setMessage("");
    const checked = validateReview({ name, comment, rating });
    if (typeof checked === "string") {
      setError(checked);
      return;
    }
    submitting.current = true;
    setSending(true);
    setError("");
    try {
      await sendChange(editing ? "PATCH" : "POST", {
        ...checked,
        ...(editing ? { id: editing } : {}),
      });
      setMessage(
        editing
          ? "Comentario actualizado."
          : "¡Gracias! Tu comentario se ha publicado.",
      );
      if (!editing) setPage(1);
      resetForm();
      refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo enviar el comentario. Inténtalo de nuevo.",
      );
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return (
    <section
      aria-labelledby="reviews-title"
      className="page-container pb-6 pt-16 sm:pt-20"
    >
      <div className="mb-8 text-center">
        <p className="eyebrow">TU OPINIÓN CUENTA</p>
        <h2 id="reviews-title" className="section-title mt-3">
          ¿Qué te parece Bingo Web?
        </h2>
        <p className="mt-3 text-sm text-muted-foreground">
          Déjanos un comentario y califícanos de 1 a 5 estrellas.
        </p>
        {list.data && list.data.total > 0 && (
          <p className="mt-4 font-semibold">
            <Star
              aria-hidden="true"
              className="mr-1 inline size-5 fill-amber-400 text-amber-500"
            />
            {list.data.average.toFixed(1)} / 5 · {list.data.total}{" "}
            {list.data.total === 1 ? "opinión" : "opiniones"}
          </p>
        )}
      </div>
      <div className="space-y-8">
        <form
          ref={form}
          onSubmit={submit}
          className="space-y-5 rounded-2xl border bg-card p-5 sm:p-6"
          aria-label="Dejar una opinión"
        >
          {editing && (
            <p className="text-sm font-semibold text-primary">
              Editando tu comentario
            </p>
          )}
          <div className="space-y-5">
            <label className="block min-w-0 text-sm font-semibold md:w-[calc(50%-1rem)]">
              Nombre o usuario{" "}
              <span className="font-normal text-muted-foreground">
                (opcional)
              </span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={REVIEW_LIMITS.name}
                disabled={busy}
                autoComplete="nickname"
                placeholder="Si lo dejas vacío, aparecerás como Anónimo"
                className="mt-2 block h-11 w-full rounded-lg border bg-background px-3 font-normal"
              />
            </label>
            <fieldset disabled={busy} className="min-w-0">
              <legend className="mb-2 text-sm font-semibold">
                Tu calificación
              </legend>
              <div className="flex gap-1">
                {STARS.map((value) => (
                  <label
                    key={value}
                    className="relative flex size-11 cursor-pointer items-center justify-center rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-primary"
                  >
                    <input
                      className="peer sr-only"
                      type="radio"
                      name="review-rating"
                      value={value}
                      checked={rating === value}
                      onChange={() => setRating(value)}
                      required
                      aria-label={`${value} ${value === 1 ? "estrella" : "estrellas"} de 5`}
                    />
                    <Star
                      aria-hidden="true"
                      className={`size-8 ${value <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                    />
                  </label>
                ))}
              </div>
              <p
                className="mt-1 text-xs text-muted-foreground"
                aria-live="polite"
              >
                {rating
                  ? `${rating} de 5 estrellas`
                  : "Selecciona las estrellas"}
              </p>
            </fieldset>
          </div>
          <label className="block text-sm font-semibold">
            Comentario
            <textarea
              ref={textarea}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              required
              maxLength={REVIEW_LIMITS.comment}
              disabled={busy}
              rows={4}
              placeholder="Cuéntanos tu experiencia…"
              className="mt-2 block w-full resize-y rounded-lg border bg-background p-3 font-normal"
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Tu comentario y el nombre que escribas serán públicos.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p role="status" className="text-sm text-primary">
            {message}
          </p>
          <div className="flex justify-end">
            {editing && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="mr-3 h-11"
                onClick={resetForm}
              >
                Cancelar
              </Button>
            )}
            <Button
              type="submit"
              disabled={busy || list.loading}
              className="h-11"
            >
              {sending
                ? "Guardando…"
                : editing
                  ? "Guardar cambios"
                  : "Publicar comentario"}
            </Button>
          </div>
        </form>
        <div aria-busy={list.loading}>
          <h3 className="mb-4 text-lg font-bold">Comentarios</h3>
          {list.loading && (
            <p role="status" className="mb-4 text-sm text-muted-foreground">
              Cargando comentarios…
            </p>
          )}
          {list.error && (
            <div role="alert" className="mb-4">
              <p className="mb-2 text-sm text-destructive">{list.error}</p>
              <Button type="button" variant="outline" onClick={refresh}>
                Reintentar
              </Button>
            </div>
          )}
          {list.data && !list.data.total && (
            <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
              Todavía no hay comentarios. ¡Sé el primero en opinar!
            </p>
          )}
          <ul className="space-y-4">
            {list.data?.items.map((review) => (
              <li key={review.id} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="break-words font-bold">
                    {review.name || "Anónimo"}
                  </h4>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className="flex gap-0.5"
                      aria-label={`${review.rating} de 5 estrellas`}
                    >
                      {STARS.map((value) => (
                        <Star
                          key={value}
                          aria-hidden="true"
                          className={`size-4 ${value <= review.rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                        />
                      ))}
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-6">
                    {review.comment}
                  </p>
                  <div className="-mb-1 flex shrink-0 items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-primary"
                      disabled={busy || !review.canManage}
                      title={
                        review.canManage
                          ? "Modificar comentario"
                          : "Solo el autor puede modificar este comentario"
                      }
                      aria-label={`Modificar comentario de ${review.name || "Anónimo"}`}
                      onClick={() => editReview(review)}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      disabled={busy || !review.canManage}
                      title={
                        review.canManage
                          ? "Eliminar comentario"
                          : "Solo el autor puede eliminar este comentario"
                      }
                      aria-label={`Eliminar comentario de ${review.name || "Anónimo"}`}
                      onClick={() => {
                        setDeleteError("");
                        setPendingDelete(review);
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {list.data && list.data.pages > 1 && (
            <nav
              aria-label="Páginas de comentarios"
              className="mt-5 flex flex-wrap items-center gap-3"
            >
              <Button
                type="button"
                variant="outline"
                disabled={list.loading || list.data.page <= 1}
                onClick={() => setPage(list.data!.page - 1)}
              >
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                {list.data.page} de {list.data.pages}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={list.loading || list.data.page >= list.data.pages}
                onClick={() => setPage(list.data!.page + 1)}
              >
                Siguiente
              </Button>
            </nav>
          )}
        </div>
      </div>
      <dialog
        ref={confirmation}
        aria-labelledby="delete-review-title"
        aria-describedby="delete-review-description"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => {
          event.preventDefault();
          if (!deleting) setPendingDelete(null);
        }}
      >
        <h2 id="delete-review-title" className="text-lg font-bold">
          ¿Quieres eliminar este comentario?
        </h2>
        <p
          id="delete-review-description"
          className="mt-3 text-sm text-muted-foreground"
        >
          El comentario y su calificación se eliminarán.
        </p>
        {deleteError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {deleteError}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={deleting}
            autoFocus
            onClick={() => setPendingDelete(null)}
          >
            No
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={confirmDelete}
          >
            {deleting ? "Eliminando…" : "Sí"}
          </Button>
        </div>
      </dialog>
    </section>
  );
}
