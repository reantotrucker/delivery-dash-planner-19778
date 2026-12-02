import { describe, expect, test } from "bun:test";
import { spreadVehicleMarkers } from "./spreadVehicleMarkers.ts";

describe("vehicle display positions", () => {
  test("separates vehicles at the same position without changing GPS input", () => {
    const points = Array.from({ length: 10 }, () => ({ x: 300, y: 300 }));
    const output = spreadVehicleMarkers(points);
    output.forEach((a, i) => output.slice(i + 1).forEach((b) => {
      expect(Math.abs(a.x - b.x) >= 64 || Math.abs(a.y - b.y) >= 56).toBe(true);
    }));
    expect(points).toEqual(Array.from({ length: 10 }, () => ({ x: 300, y: 300 })));
  });
  test("separates nearby vehicles", () => {
    const [a, b] = spreadVehicleMarkers([{ x: 0, y: 0 }, { x: 20, y: 10 }]);
    expect(Math.abs(a.x - b.x) >= 64 || Math.abs(a.y - b.y) >= 56).toBe(true);
  });
  test("keeps two coincident icons at the compact minimum radius", () => {
    const output = spreadVehicleMarkers([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    output.forEach((point) => expect(Math.hypot(point.x, point.y)).toBeCloseTo(28));
    expect(Math.hypot(output[0].x - output[1].x, output[0].y - output[1].y)).toBeCloseTo(56);
  });
  test("leaves isolated vehicles in their real position", () => {
    const points = [{ x: 0, y: 0 }, { x: 400, y: 400 }];
    expect(spreadVehicleMarkers(points)).toEqual(points);
  });
});