import { CaseView } from '../dataset';
import { Condition, DEFAULTS, order, random, shuffle, Step, Task } from './protocol';

/** Trials per condition, in the aiming and contrast tasks. */
const PER_CONDITION = 8;

const AIMS: readonly Condition[] = [
  { id: 'direct', label: 'Direct touch', settings: { ...DEFAULTS, aim: 'direct' } },
  { id: 'loupe', label: 'Loupe', settings: { ...DEFAULTS, aim: 'loupe' } },
  { id: 'magnet', label: 'Loupe and magnet', settings: { ...DEFAULTS, magnet: true } },
];

/** The same points of the study, aimed at with each technique; the error is in image pixels. */
export const AIMING: Task = {
  id: 'aim',
  title: 'Aiming',
  about:
    'Eight points of the study, aimed at with each technique: direct touch, the loupe, and the ' +
    'loupe with its magnet. Zoom and pan as you like; the time runs from the first touch to the ' +
    'confirmation.',
  instruction: 'aim at the blue ring, lift, then slide from the mark to confirm',
  unit: 'px',
  conditions: AIMS,
  plan(session, study) {
    const points = targets(study.views, PER_CONDITION, session + 1);
    return order(AIMS, session).flatMap((condition, k) =>
      shuffle(points, session * 10 + k).map(({ view, x, y }): Step => ({
        condition,
        study,
        trial: { task: 'aim', view, x, y },
        score: ({ target }) => {
          // An aiming trial ends on its confirmed target.
          const aimed = target!;
          return {
            error: Math.hypot(aimed.x - x, aimed.y - y),
            details: { targetX: x, targetY: y, aimedX: aimed.x, aimedY: aimed.y },
          };
        },
      })),
    );
  },
};

const CONTRASTS: readonly Condition[] = [
  { id: 'slide', label: 'Two-finger slide', settings: { ...DEFAULTS, contrast: 'slide' } },
  { id: 'thumb', label: 'Thumb and finger', settings: { ...DEFAULTS, contrast: 'thumb' } },
  { id: 'tap', label: 'Two-finger tap', settings: { ...DEFAULTS, contrast: 'tap' } },
];

/**
 * The same reference windows, matched with each contrast gesture; the error is the mean gap in
 * gray level over the breast, in percent.
 */
export const CONTRAST: Task = {
  id: 'contrast',
  title: 'Contrast',
  about:
    'Eight windows to match on the study, with each gesture: a two-finger slide, one finger while ' +
    'the thumb holds a button, and a two-finger tap that fits the window to the tissue under it. ' +
    'The reference is drawn on the upper half of the view.',
  instruction: 'make the lower half look like the upper one, then tap Done',
  unit: '% gray',
  conditions: CONTRASTS,
  plan(session, study) {
    const windows = references(study.views.length, PER_CONDITION, session + 1);
    return order(CONTRASTS, session).flatMap((condition, k) =>
      shuffle(windows, session * 10 + k).map(({ view, shift, scale }): Step => ({
        condition,
        study,
        trial: { task: 'contrast', view, shift, scale },
        score: ({ window, reference, gap }) => ({
          error: (gap ?? NaN) * 100,
          details: {
            referenceCenter: reference?.center ?? NaN,
            referenceWidth: reference?.width ?? NaN,
            center: window.center,
            width: window.width,
          },
        }),
      })),
    );
  },
};

const DEPTHS: readonly Condition[] = [
  { id: 'rail', label: 'Rail', settings: { ...DEFAULTS, focusOnTap: false } },
  { id: 'tap', label: 'Tap to focus', settings: { ...DEFAULTS, focusOnTap: true } },
];

/**
 * Every annotated lesion of the dataset, found from the central frame: each once per session,
 * with the technique its half of the lesions has that session. The error is in frames from the
 * frame Duke annotated.
 */
export const DEPTH: Task = {
  id: 'depth',
  title: 'Depth',
  about:
    'Every lesion Duke annotated, ringed on its view, to bring into its sharpest frame from the ' +
    'central one: half of them with the rail alone, half by tapping the tissue, the halves ' +
    'swapping from one session to the next.',
  instruction: 'bring the ringed lesion into its sharpest frame, then tap Done',
  unit: 'frames',
  conditions: DEPTHS,
  plan(session, _, studies) {
    const lesions = shuffle(
      studies.flatMap((study) =>
        study.views.flatMap((v, view) => v.findings.map((finding) => ({ study, view, finding }))),
      ),
      1,
    );
    return order(DEPTHS, session).flatMap((condition) => {
      const half = (DEPTHS.indexOf(condition) + session) % DEPTHS.length;
      return lesions
        .filter((_, i) => i % DEPTHS.length === half)
        .sort((a, b) => a.study.id.localeCompare(b.study.id))
        .map(({ study, view, finding }): Step => ({
          condition,
          study,
          trial: {
            task: 'depth',
            view,
            x: finding.x + finding.width / 2,
            y: finding.y + finding.height / 2,
          },
          score: ({ frame }) => ({
            error: Math.abs(frame - finding.slice),
            details: { lesionFrame: finding.slice, frame },
          }),
        }));
    });
  },
};

export const TASKS: readonly Task[] = [AIMING, CONTRAST, DEPTH];

/**
 * `count` points spread over the views, inside the breast: between 15 and 85 % of the way from
 * the nipple to the chest wall, within 30 % of the breast's height of the nipple's level.
 */
export function targets(
  views: readonly CaseView[],
  count: number,
  seed: number,
): { view: number; x: number; y: number }[] {
  const next = random(seed);
  return Array.from({ length: count }, (_, i) => {
    const view = i % views.length;
    const { nipple, crop, laterality } = views[view];
    const wall = laterality === 'R' ? crop.x + crop.width : crop.x;
    const along = 0.15 + 0.7 * next();
    const across = (next() * 2 - 1) * 0.3 * crop.height;
    return { view, x: nipple.x + along * (wall - nipple.x), y: nipple.y + across };
  });
}

/**
 * `count` windows spread over `views` views: the header's window moved by up to a quarter of its
 * width either way, and scaled between 0.35 and 1.4 evenly in log.
 */
export function references(
  views: number,
  count: number,
  seed: number,
): { view: number; shift: number; scale: number }[] {
  const next = random(seed);
  return Array.from({ length: count }, (_, i) => ({
    view: i % views,
    shift: (next() * 2 - 1) * 0.25,
    scale: 0.35 * 4 ** next(),
  }));
}
