/* The Oldest View (Reverchon mall) - web module, part 2: object builders and door/elevator/plant logic.
   Ported from TheOldestView.Manager_M (BuildDoor, BuildElevadoor, BuildFence, BuildPlant, BuildJunk) and the
   malldoor / elevadoor / HidePlant classes. Builders return plain "spawn specs" (what to place, where, how big);
   the engine layer turns specs into real objects. Directions: 0=N 1=E 2=S 3=W. 1 cell = 10 units. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else { const R = (root.Reverchon = root.Reverchon || {}); Object.assign(R, factory()); }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]];            // N E S W as (dx,dz)
  const ROT = [0, 90, 180, -90];                              // Y rotation per direction (fence rotates 90/180/-90 for E/S/W)
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dirVec = (d) => [DIR[d][0], 0, DIR[d][1]];
  const rightOf = (d) => dirVec((d + 1) % 4);
  const center = (c) => [c.x * 10 + 5, 0, c.z * 10 + 5];

  // ---- BuildDoor: store gate. Quad 30x20, 5 up, facing out of the cell; a back-face copy rotated 180. ----
  // Neighbouring cells 10 units left/right along the gate that don't exist get the gate "locked" (not a store).
  function buildDoor(cell, dir, exists) {
    const pos = add(center(cell), [0, 5, 0]);
    const spec = {
      kind: "door", material: "gatea", pos, lookAt: add(pos, dirVec(dir)), scale: [30, 20, 0.01], backFace: true, collider: true,
      locked: false,
    };
    const cp = center(cell), d = dirVec(dir), r = rightOf(dir);
    // the original probes (centre+dir +/- right*10) and (centre-dir +/- right*10); a probe that lands outside the floor locks the door
    const probes = [add(add(cp, d), mul(r, 10)), add(add(cp, d), mul(r, -10)), add(add(cp, mul(d, -1)), mul(r, 10)), add(add(cp, mul(d, -1)), mul(r, -10))];
    for (const p of probes) if (!exists(Math.floor(p[0] / 10), Math.floor(p[2] / 10))) spec.locked = true;
    return spec;
  }
  // Store counter text: "0/" + min(openDoors, 30) (the HUD cap inside BuildDoor; the cycle code uses 25 elsewhere)
  // Initialize (level start) uses a cap of 25; BuildDoor itself rewrites it with 30 once a door is added.
  const notebookText = (open, cap) => "0/" + Math.min(open, cap || 30);
  // Level start order from Manager_M.Initialize: AddNotebookTotal(5) -> BuildFences(hall) -> for every door of a category-2 room
  // BuildDoor (stores), every door of a category-8 room BuildElevadoor, then BuildTopper per elevator -> spawn JulienNPCObject.
  function placeAll(rooms, exists) {
    const out = { doors: [], elevators: [], toppers: [] };
    for (const r of rooms) for (const d of r.doors || []) {
      if (r.category === 2) out.doors.push(buildDoor(d.cell, d.dir, exists));
      else if (r.category === 8) { out.elevators.push(buildElevator(d.cell, d.dir)); out.toppers.push({ kind: "topper", material: "eltop", cell: d.cell }); }
    }
    return out;
  }

  // ---- BuildElevadoor: closed elevator door 10x10, top piece 9 up, button on the nearest wall ----
  function buildElevator(cell, dir) {
    const c = center(cell), d = dirVec(dir);
    return {
      kind: "elevator", material: "elclose", topMaterial: "eltop", scale: [10, 10, 0.01], backFace: true,
      pos: add(add(c, [0, 1, 0]), mul(d, 5)), topPos: add(add(c, mul(d, 5)), [0, 9, 0]), room: cell.room,
      button: cell.walls > 0 ? { dir: pickButtonDir(cell, dir), model: "butt" } : null,
    };
  }
  function pickButtonDir(cell, dir) {          // IL checks HasWallInDirection on opposite, then the other three, and takes the first wall
    const opp = (dir + 2) % 4;
    for (const d of [opp, 1, 2, 0, 3]) if (cell.wallDirs && cell.wallDirs.includes(d)) return d;
    return opp;
  }

  // ---- AddCellsAndDoors_Hall / AddSafeCells / _Forced (ReverchonPlugin): how the hall RoomAsset is filled ----
  // Every hall cell is copied with type 0 (open interior); cells that had walls become potentialDoorPositions;
  // all cell positions are entity-safe and event-safe. Forced: required doors = forced doors.
  function hallAsset(cells) {
    const open = cells.map((c) => ({ x: c.x, z: c.z, room: c.room, type: 0 }));
    const potentialDoorPositions = cells.filter((c) => c.type !== 0).map((c) => ({ x: c.x, z: c.z }));
    const pos = cells.map((c) => ({ x: c.x, z: c.z }));
    return { cells: open, potentialDoorPositions, entitySafeCells: pos, eventSafeCells: pos.slice() };
  }
  const forcedAsset = (cells, forced) => ({ cells, forcedDoorPositions: forced, requiredDoorPositions: forced });

  // ---- BuildFence: invisible-to-nav wall 10 x 74 x 0.01, 5 out and 5 up, material mediumbart, carves the navmesh ----
  function buildFence(cell, dir) {
    return {
      kind: "fence", material: "mediumbart", pos: add(add(center(cell), mul(dirVec(dir), 5)), [0, 5, 0]),
      rotY: ROT[dir], scale: [10, 74, 0.01], backFace: true,
      collider: { pos: [0, -4.5, 0], scale: [10, 0.25, 0.01] }, navObstacle: { carving: true, carveOnlyStationary: false }, keepBlocking: true,
    };
  }

  // ---- BuildPlant: hiding plant 10x10 at y=3..5 (material "plant"). HidePlant logic below. ----
  function buildPlant(cell) {
    return { kind: "plant", material: "plant", pos: add(center(cell), [0, 5, 0]), scale: [10, 10, 0.01], hideBase: 5, hideRate: 0.1 };
  }

  // ---- BuildJunk: random props in hall cells ----
  const MACHINES = ["SodaMachine", "ZestyMachine", "DietSodaMachine", "Plant", "WaterFountain"];
  const ITEMS = ["Apple", "GrapplingHook 1", "NanaPeel", "Safety Scissors", "DietBsoda", "DietBsoda", "Bsoda",
    "Quarter", "Quarter", "Quarter", "Quarter", "Boots", "Zesty", "Zesty", "Quarter", "Quarter", "Quarter", "Boots", "Zesty", "AlarmClock", "ChalkEraser"];
  function buildJunk(cells, rng) {
    rng = rng || Math.random;
    const ri = (a, b) => a + Math.floor(rng() * (b - a));      // Random.Range(int,int): max exclusive
    const out = [];
    const nMachines = ri(2, 11), nItems = ri(0, 4) + 0;
    for (let i = 0; i < nMachines && cells.length; i++) {
      const c = cells[ri(0, cells.length)];
      out.push({ kind: "machine", name: MACHINES[ri(0, MACHINES.length)], pos: add(center(c), [ri(-5, 4), 0, ri(-5, 4)]) });
    }
    for (let i = 0; i < nItems && cells.length; i++) {
      const c = cells[ri(0, cells.length)];
      out.push({ kind: "item", name: ITEMS[ri(0, ITEMS.length)], pos: add(center(c), [ri(-5, 4), 1, ri(-5, 4)]) });
    }
    return out;
  }

  // ---- malldoor: click to lock/unlock a store (VentHit_ sound, 99-char code keypad kept for the door-code puzzle) ----
  class MallDoor {
    constructor(spec, mgr) { this.spec = spec; this.mgr = mgr; this.locked = !!spec.locked; this.sounds = []; }
    clicked() {
      if (this.locked) return false;
      this.sounds.push("VentHit_");
      this.locked = true;                         // OHIO coroutine locks it, then framedelaykeys -> Manager_M.UpdaterNotebooks
      this.mgr.locked += 1;
      return true;
    }
  }

  // ---- elevadoor: open on click, auto-closes 2 s later, ButtonPressed starts the 5 s / 4 s / 6 s sequence ----
  class ElevatorDoor {
    constructor() { this.open = false; this.locked = false; this.superLocked = false; this.closetimer = -1; this.active = false; this.sounds = []; this.t = []; }
    lock() { this.superLocked = true; this.closetimer = -1; if (this.open) { this.open = false; this.sounds.push("Elv_Close_Real"); } }
    clicked() {
      if (this.locked || this.superLocked || this.open) return false;
      this.open = true; this.sounds.push("Elv_Open_Real"); this.closetimer = 2; return true;
    }
    buttonPressed() {                              // ButtonPressed: active, locked; WEE after 5 s, muter after 2 s
      if (this.active) return;
      this.active = true; this.locked = true; this.closetimer = 0;
      this.t.push({ at: 2, fn: "muter" }, { at: 5, fn: "WEE" });
    }
    update(dt) {
      if (this.closetimer > 0) { this.closetimer -= dt; if (this.closetimer <= 0 && this.open) { this.open = false; this.closetimer = -1; this.sounds.push("Elv_Close_Real"); } }
      this.t.forEach((e) => (e.at -= dt));
      const due = this.t.filter((e) => e.at <= 0);
      this.t = this.t.filter((e) => e.at > 0);
      for (const e of due) this._fire(e.fn);
    }
    _fire(fn) {
      if (fn === "WEE") { this.t.push({ at: 4, fn: "beep" }, { at: 6, fn: "WAHOO" }); }                 // EEW
      else if (fn === "beep") { this.sounds.push("Activity_Correct"); }
      else if (fn === "WAHOO") { this.locked = false; this.active = false; this.clicked(); }
    }
  }

  // ---- HidePlant: standing in a plant cell and not moving keeps hidetimer topped up so Julien loses you ----
  class HidePlant {
    constructor(mgr) { this.mgr = mgr; this.movement = 0; }
    update(dt, playerInPlantCell, moved) {
      if (!playerInPlantCell) return;
      if (!moved) this.mgr.hidetimer = 5; else this.mgr.hidetimer = Math.max(this.mgr.hidetimer, 0.1);
    }
  }

  return { hallAsset, forcedAsset, placeAll, buildDoor, buildElevator, buildFence, buildPlant, buildJunk, notebookText, MallDoor, ElevatorDoor, HidePlant, MACHINES, ITEMS };
});
