import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/babylon-preview.js", import.meta.url), "utf8");

test("primary south arrival is a 4.8m clear aperture, not a continuous wall", () => {
  assert.ok(source.includes('D-01 south exterior wall west return",35.6,9,.8,-20.2'));
  assert.ok(source.includes('D-01 south exterior wall east return",35.6,9,.8,20.2'));
  assert.ok(!source.includes('box("HQ south exterior wall",76,9,.8'));
  assert.ok(source.includes('D-01 south entrance threshold",4.8'));
});

test("four department passages are 3.2m wide and mapped to approved IDs", () => {
  for (const id of [
    "D-02-northwest-wing",
    "D-03-northeast-wing",
    "D-04-southeast-wing",
    "D-05-southwest-wing",
  ]) assert.ok(source.includes(id), "missing " + id);
  assert.ok(source.includes("openingHalf=1.6"));
  assert.ok(source.includes("openingCenterZ=z<0?-8:8"));
  assert.ok(source.includes('passage threshold",.32,.08,3.2'));
});

test("wing openings remain aligned to the existing employee connector waypoints", () => {
  for (const waypoint of [
    'creative:{connector:new Vector3(-11,0,-8)',
    'studio3d:{connector:new Vector3(11,0,-8)',
    'engineering:{connector:new Vector3(11,0,8)',
    'research:{connector:new Vector3(-11,0,8)',
  ]) assert.ok(source.includes(waypoint), "missing route " + waypoint);
});

test("existing employee persistence key is preserved", () => {
  assert.ok(source.includes("zore.employee-motion.v2"));
});
