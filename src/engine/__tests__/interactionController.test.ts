import { describe, expect, it } from 'vitest';
import { clientToArtworkCoords, computeContainTransform } from '../interactionController';

describe('computeContainTransform', () => {
  it('fits complete tall artwork inside wide viewport without cropping and centers horizontally', () => {
    // Tall 1000x1500 artwork inside wide 1920x1080 viewport
    const tf = computeContainTransform(1920, 1080, 1000, 1500);
    // scale = min(1920/1000 = 1.92, 1080/1500 = 0.72) -> 0.72
    expect(tf.scale).toBeCloseTo(0.72, 5);
    // Scaled width = 1000 * 0.72 = 720 -> centered offsetX = (1920 - 720) / 2 = 600
    expect(tf.offsetX).toBeCloseTo(600, 5);
    expect(tf.offsetY).toBeCloseTo(0, 5);
  });

  it('fits complete wide artwork inside tall viewport without cropping and centers vertically', () => {
    const tf = computeContainTransform(800, 1200, 1600, 1200);
    // scale = min(0.5, 1.0) = 0.5; scaled height = 600 -> offsetY = (1200 - 600)/2 = 300
    expect(tf.scale).toBeCloseTo(0.5, 5);
    expect(tf.offsetX).toBeCloseTo(0, 5);
    expect(tf.offsetY).toBeCloseTo(300, 5);
  });
});

describe('clientToArtworkCoords', () => {
  it('maps center and edges of contained artwork accurately to artwork coordinates', () => {
    const viewport = computeContainTransform(1920, 1080, 1000, 1500);
    const rect = {
      left: 0,
      top: 0,
      width: 1920,
      height: 1080,
      right: 1920,
      bottom: 1080,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;

    const camera = {
      focalX: 500,
      focalY: 750,
      zoom: 1,
      driftX: 0,
      driftY: 0,
    };

    const center = clientToArtworkCoords(960, 540, rect, viewport, camera);
    expect(center.x).toBeCloseTo(500, 2);
    expect(center.y).toBeCloseTo(750, 2);

    // Top-left edge of centered artwork sits at x = 600, y = 0
    const topLeft = clientToArtworkCoords(600, 0, rect, viewport, camera);
    expect(topLeft.x).toBeCloseTo(0, 2);
    expect(topLeft.y).toBeCloseTo(0, 2);
  });
});
