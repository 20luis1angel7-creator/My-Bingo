import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAIN_ROOM,
  deleteRoom,
  ROOMS_KEY,
  readRooms,
  restoreRooms,
  roomStorageKey,
  createRoom,
  rememberSharedRoom,
} from "../.test-build/rooms.js";
import { STORAGE_KEY } from "../.test-build/engine.js";

test("room modes persist while legacy rooms keep their original format", () => {
  for (const mode of ["cards", "full"]) {
    const room = { id: "sala-a", name: "Sala nueva", mode };
    assert.deepEqual(restoreRooms([room]), [room]);
  }
  assert.equal(
    restoreRooms([{ id: "a", name: "Invalid", mode: "unknown" }]),
    null,
  );
  assert.deepEqual(restoreRooms([{ id: "a", name: "Legacy" }]), [
    { id: "a", name: "Legacy" },
  ]);
});

test("room creation stores isolated mode and collection, and rolls back a failed save", () => {
  const data = new Map([[STORAGE_KEY, "existing cards"]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const previousCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  let id = 0;
  let failRegistry = false;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { randomUUID: () => `test-${++id}` },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        if (failRegistry && key === ROOMS_KEY) throw Error("storage failure");
        data.set(key, value);
      },
      removeItem: (key) => data.delete(key),
    },
  });
  try {
    const full = createRoom(" Full game ", "full");
    const manual = createRoom("My cards", "cards");
    assert.equal(full.name, "Full game");
    assert.equal(readRooms().find((room) => room.id === full.id).mode, "full");
    assert.deepEqual(JSON.parse(data.get(roomStorageKey(full.id))), {
      version: 3,
      cards: [],
      drawn: [],
    });
    assert.deepEqual(JSON.parse(data.get(roomStorageKey(manual.id))), {
      version: 3,
      cards: [],
    });
    assert.equal(data.get(STORAGE_KEY), "existing cards");
    const sharedId = "12345678-1234-1234-1234-123456789abc";
    const originalCards = data.get(roomStorageKey(full.id));
    const linked = rememberSharedRoom(sharedId, full.name, full.id);
    assert.equal(linked.id, full.id);
    assert.equal(
      readRooms().find((room) => room.id === full.id).sharedId,
      sharedId,
    );
    assert.equal(data.get(roomStorageKey(full.id)), originalCards);
    assert.equal(rememberSharedRoom(sharedId, full.name).id, full.id);
    assert.equal(readRooms().length, 3);
    assert.throws(() => createRoom(" ", "cards"));
    assert.throws(() => createRoom("Invalid", "unknown"));
    failRegistry = true;
    assert.throws(() => createRoom("Failed room", "full"));
    assert.equal(data.has(roomStorageKey("sala-test-3")), false);
    assert.equal(readRooms().length, 3);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
    if (previousCrypto)
      Object.defineProperty(globalThis, "crypto", previousCrypto);
    else delete globalThis.crypto;
  }
});

test("rooms preserve the existing storage key and isolate new collections", () => {
  assert.equal(roomStorageKey(MAIN_ROOM.id), STORAGE_KEY);
  assert.notEqual(roomStorageKey("sala-a"), STORAGE_KEY);
  assert.notEqual(roomStorageKey("sala-a"), roomStorageKey("sala-b"));
  assert.deepEqual(restoreRooms([{ id: "sala-a", name: " Domingo " }]), [
    { id: "sala-a", name: "Domingo" },
  ]);
  assert.deepEqual(restoreRooms([MAIN_ROOM]), [MAIN_ROOM]);
});

test("invalid room registries are rejected", () => {
  for (const value of [
    null,
    {},
    [{ id: "../invalid", name: "Sala" }],
    [{ id: "sala-a", name: " " }],
    [
      { id: "sala-a", name: "Sala" },
      { id: "sala-a", name: "Otra" },
    ],
  ]) {
    assert.equal(restoreRooms(value), null);
  }
});

test("deleting rooms removes their cards, preserves other rooms and persists an empty list", () => {
  const other = { id: "sala-a", name: "Domingo" };
  const data = new Map([
    [ROOMS_KEY, JSON.stringify([MAIN_ROOM, other])],
    [STORAGE_KEY, "main cards"],
    [roomStorageKey(other.id), "other cards"],
  ]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
  });
  try {
    assert.deepEqual(deleteRoom(MAIN_ROOM.id), [other]);
    assert.equal(data.has(STORAGE_KEY), false);
    assert.equal(data.get(roomStorageKey(other.id)), "other cards");
    assert.deepEqual(readRooms(), [other]);
    assert.deepEqual(deleteRoom(other.id), []);
    assert.equal(data.has(roomStorageKey(other.id)), false);
    assert.deepEqual(readRooms(), []);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});

test("failed room deletion restores the card data", () => {
  const data = new Map([[STORAGE_KEY, "main cards"]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        if (key === ROOMS_KEY) throw new Error("storage failure");
        data.set(key, value);
      },
      removeItem: (key) => data.delete(key),
    },
  });
  try {
    assert.throws(() => deleteRoom(MAIN_ROOM.id));
    assert.equal(data.get(STORAGE_KEY), "main cards");
    assert.deepEqual(readRooms(), [MAIN_ROOM]);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});

test("room lookup reads saved rooms without changing existing cartones", () => {
  const data = new Map([[STORAGE_KEY, "existing cards"]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => data.get(key) ?? null },
  });
  try {
    assert.deepEqual(readRooms(), [MAIN_ROOM]);
    data.set(ROOMS_KEY, JSON.stringify([{ id: "sala-a", name: "Domingo" }]));
    assert.equal(readRooms()[0].name, "Domingo");
    assert.equal(data.get(STORAGE_KEY), "existing cards");
    data.set(ROOMS_KEY, "invalid JSON");
    assert.throws(() => readRooms());
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  }
});
