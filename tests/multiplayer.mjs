import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import * as server from "../.test-build/online/multiplayer/server.js";
import * as model from "../.test-build/online/multiplayer/model.js";
import { applyDrawnNumbers, createGame } from "../.test-build/engine.js";

const previous = process.env.BINGO_DATA_DIR;
let directory;
before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "bingo-online-"));
  process.env.BINGO_DATA_DIR = directory;
});
after(async () => {
  if (previous === undefined) delete process.env.BINGO_DATA_DIR;
  else process.env.BINGO_DATA_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});

function route(file) {
  const source = ts.transpileModule(
    readFileSync(new URL(file, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const context = createContext({
    exports: {},
    require: (name) => (name.endsWith("/model") ? model : server),
  });
  runInContext(source, context);
  return context.exports;
}
const createRoute = route("../src/app/api/rooms/route.ts");
const gameRoute = route("../src/app/api/rooms/[roomId]/route.ts");
function request(url, body, cookie) {
  return new Request(`http://localhost${url}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

test("room seed and commands reject invalid data and normalize exclusive full-card rules", () => {
  assert.equal(model.validateSeed({ name: "x", drawn: [1, 1] }), null);
  assert.equal(model.validateSeed({ name: "x", drawn: [76] }), null);
  assert.equal(model.validateSeed({ name: " ", drawn: [] }), null);
  assert.equal(
    model.validateCommand({ action: "join", name: "x".repeat(41) }),
    null,
  );
  assert.equal(model.validateCommand({ action: "draw", version: -1 }), null);
  assert.equal(
    model.validateCommand({
      action: "mode",
      version: 1,
      mode: "unknown",
      checked: true,
    }),
    null,
  );
  assert.deepEqual(
    model.validateSeed({
      name: " Prueba ",
      drawn: [1, 15],
      winModes: ["full", "straight"],
    }),
    { name: "Prueba", drawn: [1, 15], winModes: ["full"] },
  );
});

test("shared API separates host and players, joins once, and synchronizes all clients", async () => {
  const response = await createRoute.POST(
    request("/api/rooms", {
      name: "Compartida",
      drawn: [7, 30],
      winModes: ["straight", "diagonal"],
    }),
  );
  assert.equal(response.status, 201);
  const cookieHost = response.headers.get("set-cookie").split(";")[0];
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  const host = await response.json();
  assert.equal(host.isHost, true);
  const context = { params: Promise.resolve({ roomId: host.id }) };
  const guestResponse = await gameRoute.GET(
    request(`/api/rooms/${host.id}`),
    context,
  );
  const cookieGuest = guestResponse.headers.get("set-cookie").split(";")[0];
  const guest = await guestResponse.json();
  assert.equal(guest.isHost, false);
  assert.equal(guest.joined, false);
  assert.equal(JSON.stringify(guest).includes("hash"), false);
  const joined = await gameRoute.POST(
    request(
      `/api/rooms/${host.id}`,
      { action: "join", name: "Ana" },
      cookieGuest,
    ),
    context,
  );
  assert.equal(joined.status, 200);
  const player = await joined.json();
  assert.equal(player.players.length, 2);
  assert.equal(player.joined, true);
  assert.equal(
    (
      await gameRoute.POST(
        request(
          `/api/rooms/${host.id}`,
          { action: "draw", version: player.version },
          cookieGuest,
        ),
        context,
      )
    ).status,
    403,
  );
  const draw = await gameRoute.POST(
    request(
      `/api/rooms/${host.id}`,
      { action: "draw", version: player.version },
      cookieHost,
    ),
    context,
  );
  assert.equal(draw.status, 200);
  const drawn = await draw.json();
  const synchronized = await gameRoute.GET(
    request(`/api/rooms/${host.id}`, null, cookieGuest),
    context,
  );
  assert.deepEqual((await synchronized.json()).drawn, drawn.drawn);
  assert.equal(drawn.drawn.length, 3);
  assert.equal(
    (
      await gameRoute.POST(
        request(
          `/api/rooms/${host.id}`,
          { action: "reset", version: drawn.version },
          cookieGuest,
        ),
        context,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await gameRoute.POST(
        request(
          `/api/rooms/${host.id}`,
          {
            action: "mode",
            version: drawn.version,
            mode: "full",
            checked: true,
          },
          cookieGuest,
        ),
        context,
      )
    ).status,
    403,
  );
  const secondJoin = await gameRoute.POST(
    request(
      `/api/rooms/${host.id}`,
      { action: "join", name: "Otra vez" },
      cookieGuest,
    ),
    context,
  );
  assert.equal((await secondJoin.json()).players.length, 2);
});

test("concurrent host actions cannot double-draw and a full round contains 75 unique numbers", async () => {
  let room = await server.createSharedRoom(
    { name: "Sorteo", drawn: [], winModes: ["straight"] },
    "host",
  );
  const concurrent = await Promise.allSettled([
    server.commandSharedRoom(room.id, "host", {
      action: "draw",
      version: room.version,
    }),
    server.commandSharedRoom(room.id, "host", {
      action: "draw",
      version: room.version,
    }),
  ]);
  assert.equal(
    concurrent.filter((result) => result.status === "fulfilled").length,
    1,
  );
  room = await server.getSharedRoom(room.id, "host");
  for (let i = 1; i < 75; i++)
    room = await server.commandSharedRoom(room.id, "host", {
      action: "draw",
      version: room.version,
    });
  assert.equal(room.drawn.length, 75);
  assert.equal(new Set(room.drawn).size, 75);
  await assert.rejects(
    server.commandSharedRoom(room.id, "host", {
      action: "draw",
      version: room.version,
    }),
    { status: 409 },
  );
  room = await server.commandSharedRoom(room.id, "host", {
    action: "mode",
    version: room.version,
    mode: "full",
    checked: true,
  });
  assert.deepEqual(room.winModes, ["full"]);
  const hostCards = {
    version: 3,
    cards: [{ id: "host-card", game: createGame() }],
  };
  const playerCards = {
    version: 3,
    cards: [{ id: "private-card", game: createGame() }],
  };
  assert.equal(
    applyDrawnNumbers(hostCards, room.drawn).cards[0].game.marked.length,
    24,
  );
  assert.equal(
    applyDrawnNumbers(playerCards, room.drawn).cards[0].game.marked.length,
    24,
  );
  assert.equal((await server.getSharedRoom(room.id, "guest")).isHost, false);
  room = await server.commandSharedRoom(room.id, "host", {
    action: "reset",
    version: room.version,
  });
  assert.equal(room.round, 2);
  assert.deepEqual(room.drawn, []);
  assert.deepEqual(
    applyDrawnNumbers(hostCards, room.drawn).cards[0].game.marked,
    [],
  );
  await assert.rejects(server.getSharedRoom("../invalid", "guest"), {
    status: 404,
  });
});

test("host identity is stable across requests and private cookies are not part of invitation URLs", () => {
  const created = server.roomIdentity(request("/api/rooms"));
  const same = server.roomIdentity(
    request("/api/rooms", null, created.cookie.split(";")[0]),
  );
  assert.equal(same.hash, created.hash);
  assert.equal(same.cookie, undefined);
  const other = server.roomIdentity(request("/api/rooms"));
  assert.notEqual(other.hash, created.hash);
});

test("only the host can rename and remove players, with stable IDs and protected administrator", async () => {
  let room = await server.createSharedRoom(
    { name: "Usuarios", drawn: [1, 20], winModes: ["straight"] },
    "owner-users",
  );
  room = await server.commandSharedRoom(room.id, "player-a", {
    action: "join",
    name: "Repetido",
  });
  room = await server.commandSharedRoom(room.id, "player-b", {
    action: "join",
    name: "Repetido",
  });
  const first = room.players[1];
  const second = room.players[2];
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.id, "player-a");
  const rename = {
    action: "rename-player",
    playerId: first.id,
    name: "Ana",
    version: room.version,
  };
  await assert.rejects(server.commandSharedRoom(room.id, "player-b", rename), {
    status: 403,
  });
  room = await server.commandSharedRoom(room.id, "owner-users", rename);
  assert.equal(room.players[1].name, "Ana");
  assert.equal(room.players[1].id, first.id);
  assert.equal(room.players[2].name, "Repetido");
  assert.deepEqual(room.drawn, [1, 20]);
  assert.deepEqual(room.winModes, ["straight"]);
  await assert.rejects(
    server.commandSharedRoom(room.id, "owner-users", {
      action: "remove-player",
      playerId: room.players[0].id,
      version: room.version,
    }),
    { status: 403 },
  );
  await assert.rejects(
    server.commandSharedRoom(room.id, "player-b", {
      action: "remove-player",
      playerId: first.id,
      version: room.version,
    }),
    { status: 403 },
  );
  room = await server.commandSharedRoom(room.id, "owner-users", {
    action: "remove-player",
    playerId: first.id,
    version: room.version,
  });
  assert.equal(room.players.length, 2);
  assert.equal(
    room.players.some((player) => player.id === first.id),
    false,
  );
  const removed = await server.getSharedRoom(room.id, "player-a");
  assert.equal(removed.joined, false);
  assert.equal(removed.removed, true);
  const unaffected = await server.getSharedRoom(room.id, "player-b");
  assert.equal(unaffected.joined, true);
  assert.equal(unaffected.removed, false);
  await assert.rejects(
    server.commandSharedRoom(room.id, "player-a", {
      action: "join",
      name: "Volver",
    }),
    { status: 403 },
  );
  await assert.rejects(
    server.commandSharedRoom(room.id, "owner-users", {
      action: "rename-player",
      playerId: second.id,
      name: "Viejo",
      version: room.version - 1,
    }),
    { status: 409 },
  );
  assert.equal(
    model.validateCommand({
      action: "rename-player",
      version: room.version,
      playerId: second.id,
      name: " ",
    }),
    null,
  );
  assert.equal(
    model.validateCommand({
      action: "rename-player",
      version: room.version,
      playerId: second.id,
      name: "x".repeat(41),
    }),
    null,
  );
  assert.equal(
    model.validateCommand({
      action: "remove-player",
      version: room.version,
      playerId: "../invalid",
    }),
    null,
  );
  assert.deepEqual(
    model.validateCommand({
      action: "rename-player",
      version: room.version,
      playerId: second.id,
      name: " Juan ",
    }),
    {
      action: "rename-player",
      version: room.version,
      playerId: second.id,
      name: "Juan",
    },
  );
});
