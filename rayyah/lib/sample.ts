import type { ElementType } from "./plan";

/** The sample plan, in tenths of a 2000 x 1500 copy of `top-*.webp`. */
export type Point = [number, number];
export interface Shape {
  type: ElementType;
  /** Outline of the facility, or the centre line of a path. */
  points: Point[];
}

export const PATH_WIDTH = 2.8;
const box = (type: ElementType, x: number, y: number, w: number, h: number): Shape => ({ type, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });

/** Rose terraces, then the orchard. Nothing may be placed on them. */
export const PLANTED: Point[][] = [
  [[38, 0], [20, 11], [20.5, 20], [26, 31], [34, 41], [44, 51], [58, 63], [72, 74], [88.5, 84.5], [97, 83], [110, 77.5], [121, 71], [128, 68], [142, 65], [150, 60.5], [157, 53.5], [150, 50], [142, 40], [143, 33], [140, 26], [143, 21.5], [160, 19], [176, 12], [165, 3], [165, 0]],
  [[3, 20], [16, 20], [27, 32], [37, 43], [47, 53], [58, 63], [72.5, 75], [74, 84], [56, 94.5], [36, 103], [20, 103], [0, 101.5], [0, 34]],
];
/** Bare ground between the dirt track and the road. */
export const EMPTY: Point[] = [[0, 121], [30, 116], [50, 110], [80, 102], [100, 97], [122, 90], [140, 81], [160, 71], [200, 63], [200, 129], [140, 129], [95, 130.5], [50, 129], [0, 127]];
export const ROAD: Point[] = [[0, 128], [50, 130.5], [95, 132], [140, 130], [200, 129.5], [200, 142], [140, 143.5], [50, 144], [0, 140]];
export const HOUSE: Point[] = [[155, 25], [177, 18.5], [191, 32], [188, 38], [166, 48.5], [152, 35]];

export const SHAPES: Shape[] = [
  { type: "path", points: [[91, 127], [90, 97], [112, 88], [130, 79.5], [148, 70], [160, 62.5], [163, 53]] },
  { type: "path", points: [[90.4, 110.2], [134, 110.2]] },
  box("garden", 93.5, 101.5, 40.5, 6.9), box("garden", 93.5, 112, 40.5, 9.5), box("garden", 54, 111, 34, 4),
  box("seating", 96, 101.5, 9, 6.5), box("seating", 108.5, 101.5, 9, 6.5), box("seating", 96, 112.6, 9, 6.5), box("seating", 108.5, 112.6, 9, 6.5),
  box("cafe", 121.5, 101.5, 12.5, 6.5),
  box("restroom", 122, 112.6, 7, 5.5),
  { type: "parking", points: [[47, 117], [85.5, 113.5], [85.5, 125], [47, 125]] },
  box("entrance", 86.5, 126, 9, 4),
];
