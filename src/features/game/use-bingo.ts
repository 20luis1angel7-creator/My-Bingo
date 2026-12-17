"use client";

import { useEffect, useReducer, useRef } from "react";
import type { SharedRoom } from "../multiplayer/model";
import {
  createGame,
  DEFAULT_WIN_MODES,
  normalizeWinModes,
  selectWinMode,
  applyDrawnNumbers,
  drawNextNumber,
  addCard,
  removeCard,
  toggleCardNumber,
  toggleAllCardNumber,
  restoreCollection,
  STORAGE_KEY,
  type Game,
  type CardCollection,
  type WinMode,
} from "./engine";

// randomUUID is unavailable on some phones when using a local HTTP address.
function cardId() {
  return (
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) =>
      value.toString(16).padStart(8, "0"),
    ).join("")
  );
}

type RemoteDraw = Pick<SharedRoom, "drawn" | "winModes" | "version">;
type State = {
  collection: CardCollection | null;
  notice: string;
  remoteVersion?: number;
};
type Action =
  | {
      type: "load";
      collection: CardCollection;
      notice: string;
      remoteVersion?: number;
    }
  | { type: "sync"; remote: RemoteDraw }
  | { type: "add"; game: Game; id: string }
  | { type: "remove"; id: string }
  | { type: "clear-marks" }
  | { type: "draw-next"; random: number }
  | { type: "reset-draw" }
  | { type: "win-mode"; mode: WinMode; checked: boolean }
  | { type: "toggle-all"; number: number }
  | { type: "notice"; notice: string }
  | { type: "toggle"; id: string; number: number };
function reducer(state: State, action: Action): State {
  if (action.type === "notice") return { ...state, notice: action.notice };
  if (action.type === "load")
    return {
      collection: action.collection,
      notice: action.notice,
      remoteVersion: action.remoteVersion,
    };
  if (!state.collection) return state;
  if (action.type === "sync") {
    if (
      state.remoteVersion !== undefined &&
      action.remote.version <= state.remoteVersion
    )
      return state;
    const { drawn, winModes, version } = action.remote;
    const current = state.collection;
    if (
      current.drawn?.length === drawn.length &&
      current.drawn.every((number, index) => number === drawn[index]) &&
      current.winModes?.length === winModes.length &&
      current.winModes.every((mode, index) => mode === winModes[index])
    )
      return { ...state, remoteVersion: version };
    return {
      ...state,
      remoteVersion: version,
      collection: { ...applyDrawnNumbers(state.collection, drawn), winModes },
    };
  }
  if (
    state.remoteVersion !== undefined &&
    ["draw-next", "reset-draw", "win-mode"].includes(action.type)
  )
    return state;
  if (action.type === "draw-next")
    return {
      ...state,
      collection: drawNextNumber(state.collection, action.random),
    };
  if (action.type === "reset-draw")
    return state.collection.drawn
      ? { ...state, collection: applyDrawnNumbers(state.collection, []) }
      : state;
  if (
    state.collection.drawn &&
    ["clear-marks", "toggle-all", "toggle"].includes(action.type)
  )
    return state;
  if (action.type === "win-mode")
    return {
      ...state,
      collection: {
        ...state.collection,
        winModes: selectWinMode(
          state.collection.winModes ?? DEFAULT_WIN_MODES,
          action.mode,
          action.checked,
        ),
        winModesVersion: 1,
      },
    };
  if (action.type === "toggle-all")
    return {
      ...state,
      collection: toggleAllCardNumber(state.collection, action.number),
    };
  if (action.type === "clear-marks")
    return {
      ...state,
      collection: {
        ...state.collection,
        cards: state.collection.cards.map((card) => ({
          ...card,
          game: { ...card.game, marked: [] },
        })),
      },
    };
  if (action.type === "add")
    return {
      ...state,
      collection: addCard(state.collection, action.game, action.id),
    };
  if (action.type === "remove")
    return { ...state, collection: removeCard(state.collection, action.id) };
  return {
    ...state,
    collection: toggleCardNumber(state.collection, action.id, action.number),
  };
}

export function useBingo(
  storageKey = STORAGE_KEY,
  fullGame = false,
  remote?: RemoteDraw,
) {
  const initialRemote = useRef(remote);
  const [state, dispatch] = useReducer(reducer, {
    collection: null,
    notice: "",
  });
  useEffect(() => {
    let collection: CardCollection = {
      version: 3,
      cards: [{ id: cardId(), game: createGame() }],
    };
    let notice = "";
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const restored = restoreCollection(JSON.parse(saved));
        if (restored) collection = restored;
        else
          notice =
            "Los datos guardados no eran válidos. Hemos preparado un cartón nuevo.";
      }
    } catch {
      notice =
        "No pudimos recuperar tus cartones. Puedes añadirlos para jugar.";
    }
    collection = {
      ...collection,
      winModesVersion: 1,
      winModes: normalizeWinModes(
        collection.winModesVersion === 1
          ? (collection.winModes ?? DEFAULT_WIN_MODES)
          : [...(collection.winModes ?? []), ...DEFAULT_WIN_MODES],
      ),
    };
    if (fullGame)
      collection = applyDrawnNumbers(collection, collection.drawn ?? []);
    const shared = initialRemote.current;
    if (shared)
      collection = {
        ...applyDrawnNumbers(collection, shared.drawn),
        winModes: shared.winModes,
      };
    dispatch({
      type: "load",
      collection,
      notice,
      remoteVersion: shared?.version,
    });
  }, [storageKey, fullGame]);

  const loaded = state.collection !== null;
  useEffect(() => {
    if (loaded && remote) dispatch({ type: "sync", remote });
  }, [loaded, remote]);

  useEffect(() => {
    if (!state.collection) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state.collection));
    } catch {
      dispatch({
        type: "notice",
        notice:
          "El navegador no permite guardar. Puedes jugar, pero los cartones y sus marcas se perderán al salir.",
      });
    }
  }, [state.collection, storageKey]);

  return {
    ...state,
    toggle: (id: string, number: number) =>
      dispatch({ type: "toggle", id, number }),
    add: (game: Game = createGame()) =>
      dispatch({ type: "add", game, id: cardId() }),
    remove: (id: string) => dispatch({ type: "remove", id }),
    toggleAll: (number: number) => dispatch({ type: "toggle-all", number }),
    clearMarks: () => dispatch({ type: "clear-marks" }),
    drawNext: () => dispatch({ type: "draw-next", random: Math.random() }),
    resetDraw: () => dispatch({ type: "reset-draw" }),
    selectWinMode: (mode: WinMode, checked: boolean) =>
      dispatch({ type: "win-mode", mode, checked }),
  };
}
