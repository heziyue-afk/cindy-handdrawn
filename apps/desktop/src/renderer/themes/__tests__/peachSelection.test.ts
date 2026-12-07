import { describe, expect, it } from 'vitest';
import { selectionLines } from '../peach-selection';

function rect(left: number, right: number, top: number, bottom: number) {
  return {left, right, top, bottom, width: right - left, height: bottom - top};
}

describe('peach selection underline', () => {
  it('draws once across padded inline code and adjoining text on each wrapped line', () => {
    // Chromium reports both the code element's border box and its inner text.
    const rects = [
      rect(193, 363, 42, 63), rect(363, 451, 43, 66), rect(368, 445, 46, 63),
      rect(451, 728, 42, 63), rect(60, 279, 68, 91), rect(66, 273, 71, 88),
      rect(279, 327, 67, 88),
    ];
    const expected = [{l: 193, r: 728, y: 64.6}, {l: 60, r: 327, y: 89.6}];
    expect(selectionLines(rects, 0, 0, 920, 240)).toEqual(expected);
    expect(selectionLines(rects.reverse(), 0, 0, 920, 240)).toEqual(expected);
  });

  it('clips the visible fragments and leaves gaps between disjoint spans', () => {
    expect(selectionLines([
      rect(0, 55, 0, 18), rect(30, 70, 24, 42), rect(95, 120, 24, 42),
    ], 40, 20, 110, 80)).toEqual([{l: 40, r: 70, y: 40.6}, {l: 95, r: 110, y: 40.6}]);
  });
});
