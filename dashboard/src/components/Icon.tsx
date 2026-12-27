export const ICON_PATHS = {
  NEW: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z',
  ASSIGNED: 'M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 13.5c.4-2.6 2.4-4 5-4s4.600 1.400 5 4',
  EN_ROUTE: 'M2.500 8h10.500M9 4l4 4-4 4',
  IN_PROGRESS: 'M5 3l8 5-8 5V3Z',
  ON_HOLD: 'M5.500 3v10M10.500 3v10',
  COMPLETED: 'M3 8.500l3.500 3.500L13 4.500',
  CANCELLED: 'M4 4l8 8M12 4l-8 8',
  alert: 'M8 2 1.500 13.500h13L8 2ZM8 6.500v3.500M8 11.800v.2',
  close: 'M4 4l8 8M12 4l-8 8',
  plus: 'M8 3v10M3 8h10',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={ICON_PATHS[name]} />
  </svg>
);
