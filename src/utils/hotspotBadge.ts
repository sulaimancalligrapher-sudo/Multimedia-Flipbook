import type { HotspotBadgePosition, HotspotItem } from '../types/flipbook';

export const BADGE_POSITION_OPTIONS: Array<{
  value: HotspotBadgePosition;
  label: string;
}> = [
  { value: 'top-right', label: 'أعلى يمين' },
  { value: 'top-left', label: 'أعلى يسار' },
  { value: 'middle-right', label: 'وسط يمين' },
  { value: 'center', label: 'وسط' },
  { value: 'middle-left', label: 'وسط يسار' },
  { value: 'bottom-right', label: 'أسفل يمين' },
  { value: 'bottom-left', label: 'أسفل يسار' },
];

export function getBadgePositionClass(position?: HotspotBadgePosition): string {
  switch (position) {
    case 'top-right':
      return 'top-1.5 right-1.5';
    case 'top-left':
      return 'top-1.5 left-1.5';
    case 'middle-right':
      return 'top-1/2 -translate-y-1/2 right-1.5';
    case 'center':
      return 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
    case 'middle-left':
      return 'top-1/2 -translate-y-1/2 left-1.5';
    case 'bottom-left':
      return 'bottom-1.5 left-1.5';
    case 'bottom-right':
    default:
      return 'bottom-1.5 right-1.5';
  }
}

export function getVisibleBadgeText(spot: HotspotItem): string {
  if (spot.indicatorStyle !== 'badge' && spot.indicatorStyle !== 'badge_only') {
    return '';
  }
  if (spot.showBadgeLabel === false) {
    return '';
  }
  return (spot.badgeLabel || '').trim();
}
