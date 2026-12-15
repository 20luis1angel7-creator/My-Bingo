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

// Keep server reviews independent from browser-based rooms and game data.
function directory() {
  return path.join(
    process.env.BINGO_DATA_DIR ?? path.join(process.cwd(), ".data"),
    "reviews",
  );
}

export async function saveReview(input: ReviewInput): Promise<Review> {
  const checked = validateReview(input);
  if (typeof checked === "string") throw new Error(checked);
  const review: Review = {
    ...checked,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const temporary = path.join(dir, `.${review.id}.tmp`);
  try {
    await writeFile(temporary, JSON.stringify(review), {
      flag: "wx",
      mode: 0o600,
    });
    // Readers only see complete files; simultaneous submissions cannot overwrite one another.
    await rename(temporary, path.join(dir, `${review.id}.json`));
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  return review;
}

export async function listReviews(requestedPage: number): Promise<ReviewPage> {
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const names = (await readdir(dir)).filter((name) =>
    /^[a-f0-9-]{36}\.json$/.test(name),
  );
  const reviews: Review[] = [];
  // Limit simultaneous disk reads rather than opening every file at once.
  for (let offset = 0; offset < names.length; offset += 20) {
    const batch = await Promise.all(
      names.slice(offset, offset + 20).map(async (name) => {
        const value: unknown = JSON.parse(
          await readFile(path.join(dir, name), "utf8"),
        );
        const checked = validateReview(value);
        const saved = value as Review;
        if (
          typeof checked === "string" ||
          typeof saved.id !== "string" ||
          `${saved.id}.json` !== name ||
          typeof saved.createdAt !== "string" ||
          !Number.isFinite(Date.parse(saved.createdAt))
        )
          throw new Error("Invalid saved review");
        return { ...checked, id: saved.id, createdAt: saved.createdAt };
      }),
    );
    reviews.push(...batch);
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
