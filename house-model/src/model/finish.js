// Which finish level and materials a room gets. Shared by the 3D model and the
// cost takeoff so both always agree. Pure: no Three.js.
import { finishLevels } from '../config/house.js';

/** Finish for `room` on `floor`: the floor's level (or 'unfinished') plus the room's own overrides. */
export function resolveFinish(floor, room, levels = finishLevels) {
  const lvlName = room && room.finished === false && !room.stair ? 'unfinished' : floor.finish || 'better';
  const lvl = levels[lvlName];
  const o = (room && room.finish) || {};
  const floorName = o.floor
    || (room && lvl.floors[room.id]) || (room && lvl.floors[room.use]) || lvl.floors.default;
  // the level's defaults first, so the room's own wall / ceiling overrides win
  return { ...lvl, level: lvlName, floor: floorName, walls: o.walls || lvl.walls || null, ceiling: o.ceiling || lvl.ceiling || null, roughIn: !!o.roughIn };
}

/** A room as it is in the given phase (rooms with a `phase2` block change in Phase 2). */
export function roomInPhase(room, phase) {
  if (!room || !room.phase2) return room;
  const { phase2, ...p1 } = room;
  return phase >= 2 ? { ...p1, ...phase2 } : p1;
}
