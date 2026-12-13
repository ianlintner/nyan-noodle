/** Shared G1.1 reference viewports (from GRADUATION-PLAN.md §7). Non-spec helper. */
export type RefViewport = {
  label: string;
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  hasTouch: boolean;
};

export const REFERENCE_VIEWPORTS: RefViewport[] = [
  {
    label: 'phone-portrait',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
  },
  {
    label: 'phone-android',
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    hasTouch: true,
  },
  {
    label: 'phone-landscape',
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    hasTouch: true,
  },
  {
    label: 'tablet-portrait',
    viewport: { width: 820, height: 1180 },
    deviceScaleFactor: 2,
    hasTouch: true,
  },
  {
    label: 'desktop-1366',
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    hasTouch: false,
  },
  {
    label: 'desktop-1920',
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    hasTouch: false,
  },
  {
    label: 'desktop-2560',
    viewport: { width: 2560, height: 1440 },
    deviceScaleFactor: 1,
    hasTouch: false,
  },
];
