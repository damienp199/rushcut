import { describe, expect, it } from "vitest";
import { clampView, fitView, followView, MIN_SPAN, panView, zoomView } from "./view";

describe("vue du cadrage", () => {
  it("reste dans la vidéo", () => {
    expect(clampView({ from: -2, to: 3 }, 60)).toEqual({ from: 0, to: 5 });
    expect(clampView({ from: 58, to: 64 }, 60)).toEqual({ from: 54, to: 60 });
    expect(clampView({ from: -5, to: 100 }, 60)).toEqual({ from: 0, to: 60 });
  });

  it("zoome autour du point visé, qui garde sa place", () => {
    const v = zoomView({ from: 10, to: 20 }, 0.5, 12, 60);
    expect(v.to - v.from).toBeCloseTo(5);
    expect((12 - v.from) / (v.to - v.from)).toBeCloseTo(0.2);
  });

  it("ne zoome pas sous MIN_SPAN ni au-delà de la vidéo", () => {
    const near = zoomView({ from: 10, to: 10.3 }, 0.1, 10.1, 60);
    expect(near.to - near.from).toBeCloseTo(MIN_SPAN);
    expect(zoomView({ from: 10, to: 50 }, 4, 30, 60)).toEqual({ from: 0, to: 60 });
  });

  it("défile sans sortir", () => {
    expect(panView({ from: 1, to: 4 }, -3, 60)).toEqual({ from: 0, to: 3 });
  });

  it("cadre une zone avec de la marge", () => {
    expect(fitView(10, 11, 60)).toEqual({ from: 9, to: 12 });
    expect(fitView(10, 20, 60)).toEqual({ from: 9.4, to: 20.6 });
  });

  it("tourne la page quand la lecture sort de la vue", () => {
    const v = { from: 10, to: 20 };
    expect(followView(v, 15, 60)).toBe(v);
    expect(followView(v, 21, 60)).toEqual({ from: 20, to: 30 });
  });
});
