import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
  REVIEW_LIMITS,
  validateReview,
  type Review,
  type ReviewInput,
  type ReviewPage,
} from "./model";

type StoredReview = ReviewInput & {
  id: string;
  createdAt: string;
  ownerHash?: string;
};
const ID_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const mutations = new Map<string, Promise<void>>();

export class ReviewStoreError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// Keep server reviews independent from browser-based rooms and game data.
function directory() {
  return path.join(
    process.env.BINGO_DATA_DIR ?? path.join(process.cwd(), ".data"),
    "reviews",
  );
}

function publicReview(review: StoredReview, ownerHash?: string): Review {
  return {
    name: review.name,
    comment: review.comment,
    rating: review.rating,
    id: review.id,
    createdAt: review.createdAt,
    canManage: !!ownerHash && review.ownerHash === ownerHash,
  };
}

function checkedInput(input: ReviewInput) {
  const checked = validateReview(input);
  if (typeof checked === "string") throw new ReviewStoreError(checked, 400);
  return checked;
}

async function persist(review: StoredReview) {
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const temporary = path.join(dir, `.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(review), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, path.join(dir, `${review.id}.json`));
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function readReview(id: string): Promise<StoredReview> {
  if (!ID_PATTERN.test(id))
    throw new ReviewStoreError("Comentario no válido.", 400);
  let value: StoredReview;
  try {
    value = JSON.parse(
      await readFile(path.join(directory(), `${id}.json`), "utf8"),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new ReviewStoreError("El comentario ya no existe.", 404);
    throw error;
  }
  const checked = validateReview(value);
  if (
    typeof checked === "string" ||
    value.id !== id ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    throw new Error("Invalid saved review");
  return {
    ...checked,
    id,
    createdAt: value.createdAt,
    ...(typeof value.ownerHash === "string"
      ? { ownerHash: value.ownerHash }
      : {}),
  };
}

// Serialize edits and deletions of the same review in this Node installation.
async function changeReview<T>(
  id: string,
  ownerHash: string,
  action: (review: StoredReview) => Promise<T>,
): Promise<T> {
  const task = (mutations.get(id) ?? Promise.resolve()).then(async () => {
    const review = await readReview(id);
    if (!ownerHash || review.ownerHash !== ownerHash)
      throw new ReviewStoreError(
        "Solo puedes modificar tus propios comentarios.",
        403,
      );
    return action(review);
  });
  const finished = task.then(
    () => {},
    () => {},
  );
  mutations.set(id, finished);
  try {
    return await task;
  } finally {
    if (mutations.get(id) === finished) mutations.delete(id);
  }
}

export async function saveReview(
  input: ReviewInput,
  ownerHash?: string,
): Promise<Review> {
  const review: StoredReview = {
    ...checkedInput(input),
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...(ownerHash ? { ownerHash } : {}),
  };
  await persist(review);
  return publicReview(review, ownerHash);
}

export async function updateReview(
  id: string,
  input: ReviewInput,
  ownerHash: string,
): Promise<Review> {
  const checked = checkedInput(input);
  return changeReview(id, ownerHash, async (review) => {
    const updated = { ...review, ...checked };
    await persist(updated);
    return publicReview(updated, ownerHash);
  });
}

export async function deleteReview(
  id: string,
  ownerHash: string,
): Promise<void> {
  return changeReview(id, ownerHash, async () => {
    await unlink(path.join(directory(), `${id}.json`));
  });
}

export async function listReviews(
  requestedPage: number,
  ownerHash?: string,
): Promise<ReviewPage> {
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const ids = (await readdir(dir))
    .filter(
      (name) => name.endsWith(".json") && ID_PATTERN.test(name.slice(0, -5)),
    )
    .map((name) => name.slice(0, -5));
  const reviews: Review[] = [];
  for (let offset = 0; offset < ids.length; offset += 20) {
    const batch = await Promise.all(
      ids.slice(offset, offset + 20).map(async (id) => {
        try {
          return publicReview(await readReview(id), ownerHash);
        } catch (error) {
          // A review can be deleted between listing and reading its file.
          if (error instanceof ReviewStoreError && error.status === 404)
            return null;
          throw error;
        }
      }),
    );
    reviews.push(
      ...batch.filter((review): review is Review => review !== null),
    );
  }
  reviews.sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );
  const total = reviews.length;
  const pages = Math.max(1, Math.ceil(total / REVIEW_LIMITS.pageSize));
  const page = Math.min(pages, Math.max(1, Math.trunc(requestedPage) || 1));
  return {
    items: reviews.slice(
      (page - 1) * REVIEW_LIMITS.pageSize,
      page * REVIEW_LIMITS.pageSize,
    ),
    total,
    average: total
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / total
      : 0,
    page,
    pages,
  };
}
