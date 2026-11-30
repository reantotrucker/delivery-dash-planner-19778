import { describe, expect, test } from "bun:test";
import { spreadVehicleMarkers } from "./spreadVehicleMarkers.ts";

describe("vehicle display positions", () => {
  test("separates vehicles at the same position without changing GPS input", () => {
    const points = Array.from({ length: 10 }, () => ({ x: 300, y: 300 }));
    const output = spreadVehicleMarkers(points);
    output.forEach((a, i) => output.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.x - b.x) >= 120 || Math.abs(a.y - b.y) >= 64).toBe(true);
    }));
    expect(points).toEqual(Array.from({ length: 10 }, () => ({ x: 300, y: 300 })));
  });
  test("separates nearby vehicles", () => {
    const [a, b] = spreadVehicleMarkers([{ x: 0, y: 0 }, { x: 20, y: 10 }]);
    expect(Math.abs(a.x - b.x) >= 120 || Math.abs(a.y - b.y) >= 64).toBe(true);
  });
  test("leaves isolated vehicles in their real position", () => {
    const points = [{ x: 0, y: 0 }, { x: 400, y: 400 }];
    expect(spreadVehicleMarkers(points)).toEqual(points);
  });
});