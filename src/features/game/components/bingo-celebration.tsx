import { memo, useEffect, useReducer, useRef } from "react";
import { Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_WIN_MODES,
  winningCells,
  type CardCollection,
} from "../engine";

const DISPLAY_DURATION_MS = 2000;

type WinSnapshot = {
  modes: CardCollection["winModes"];
  cards: Map<
    string,
    {
      game: CardCollection["cards"][number]["game"];
      cells: number[];
    }
  >;
};

export const BingoCelebration = memo(function BingoCelebration({
  collection,
}: {
  collection: CardCollection;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const previous = useRef<WinSnapshot | null>(null);
  const [announcement, announce] = useReducer(
    (_state: string[] | null, labels: string[] | null) => labels,
    null,
  );

  useEffect(() => {
    const modes = collection.winModes ?? DEFAULT_WIN_MODES;
    const before = previous.current;
    const cards: WinSnapshot["cards"] = new Map();
    const labels: string[] = [];
    collection.cards.forEach(({ id, game }, index) => {
      const old = before?.cards.get(id);
      // Reuse results for unchanged cards, even when another card is marked.
      if (old?.game === game && before?.modes === modes) {
        cards.set(id, old);
        return;
      }
      const cells = game.marked.length < 4 ? [] : winningCells(game, modes);
      cards.set(id, { game, cells });
      // Saved winners establish the baseline without reopening the notice.
      if (before && cells.some((cell) => !old?.cells.includes(cell))) {
        labels.push(`Cartón ${index + 1}`);
      }
    });
    previous.current = { modes, cards };
    if (labels.length) announce(labels);
  }, [collection]);

  useEffect(() => {
    if (!announcement) {
      dialog.current?.close();
      return;
    }
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    const timeout = window.setTimeout(
      () => announce(null),
      DISPLAY_DURATION_MS,
    );
    // A new win resets the timer without closing and reopening the dialog.
    return () => window.clearTimeout(timeout);
  }, [announcement]);

  useEffect(() => {
    const modal = dialog.current;
    return () => modal?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="bingo-celebration-title"
      aria-describedby="bingo-celebration-cards"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border-2 border-amber-400 bg-background p-8 text-center text-foreground shadow-2xl backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault();
        announce(null);
      }}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute right-3 top-3 size-10"
        aria-label="Cerrar aviso de bingo"
        autoFocus
        onClick={() => announce(null)}
      >
        <X aria-hidden="true" />
      </Button>
      <Trophy
        aria-hidden="true"
        className="mx-auto mb-4 size-16 text-amber-500"
      />
      <h2
        id="bingo-celebration-title"
        className="text-5xl font-extrabold tracking-tight text-amber-600 dark:text-amber-300 sm:text-6xl"
      >
        ¡BINGO!
      </h2>
      <p id="bingo-celebration-cards" className="mt-4 text-lg font-semibold">
        {announcement?.join(" · ")}
      </p>
    </dialog>
  );
});
