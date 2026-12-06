import { useEffect, useReducer, useRef } from "react";
import { Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_WIN_MODES,
  winningCells,
  type CardCollection,
} from "../engine";

export function BingoCelebration({
  collection,
}: {
  collection: CardCollection;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const previous = useRef<Map<string, number[]> | null>(null);
  const [announcement, announce] = useReducer(
    (_state: string[], labels: string[]) => labels,
    [],
  );

  useEffect(() => {
    const modes = collection.winModes ?? DEFAULT_WIN_MODES;
    const current = new Map(
      collection.cards.map(({ id, game }) => [id, winningCells(game, modes)]),
    );
    const before = previous.current;
    previous.current = current;
    // Saved winners establish the baseline; celebrate newly completed wins.
    if (!before) return;
    const labels = collection.cards.flatMap(({ id }, index) => {
      const cells = current.get(id)!;
      const old = before.get(id) ?? [];
      return cells.some((cell) => !old.includes(cell))
        ? [`Cartón ${index + 1}`]
        : [];
    });
    if (labels.length) announce(labels);
  }, [collection]);

  useEffect(() => {
    if (!announcement.length) {
      dialog.current?.close();
      return;
    }
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    const timeout = window.setTimeout(() => announce([]), 2000);
    return () => {
      window.clearTimeout(timeout);
      modal?.close();
    };
  }, [announcement]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="bingo-celebration-title"
      aria-describedby="bingo-celebration-cards"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border-2 border-amber-400 bg-background p-8 text-center text-foreground shadow-2xl backdrop:bg-black/50"
      onCancel={(event) => {
        event.preventDefault();
        announce([]);
      }}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute right-3 top-3 size-10"
        aria-label="Cerrar aviso de bingo"
        autoFocus
        onClick={() => announce([])}
      >
        <X aria-hidden="true" />
      </Button>
      <Trophy
        aria-hidden="true"
        className="mx-auto mb-4 size-16 text-amber-500"
      />
      <h2
        id="bingo-celebration-title"
        className="text-5xl font-extrabold tracking-tight text-amber-600 sm:text-6xl"
      >
        ¡BINGO!
      </h2>
      <p id="bingo-celebration-cards" className="mt-4 text-lg font-semibold">
        {announcement.join(" · ")}
      </p>
    </dialog>
  );
}
