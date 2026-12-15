import { EventTabView } from '@/types/user';

export const MOBILE_WIDTH_BREAKPOINT: number = 590;
export const FULL_PAGE_CHART_BREAKPOINT: number = 1200;
export const MINIMUM_UNIX_TIMESTAMP: number = 1641013200;
export const EVENTS_AGENDA_VIEW_BREAKPOINT: number = 992;
export const DEFAULT_EVENT_TAB_VIEW = EventTabView.Month;
export const DEFAULT_COUNTRY_ID = 235;
export const ARTIST_SELLER_TYPE = 7;
export const VENUE_SELLER_TYPE = 14;
export const EVENT_REFRESH_TIMEOUT: number = 300;

export enum ActivePageKey {
  Dashboard = 1,
  SalesOverview = 2,
  Admin = 3,
  Reports = 4,
  Users = 5,
  Events = 6,
}

export enum ImageType {
  HEADERS = 'headers',
  HOMEBANNERS = 'homebanners',
  LOGOS = 'logos',
  PREVIEWS = 'previews',
  THUMBNAILS = 'thumbnails',
  FEATURED_ARTISTS = 'featured-artist',
  FAN_MOMENTS = 'fan-moments',
}

export enum ArtistTemplate {
  Original = 1,
  NewTemplateFullHeader = 2,
  NewTemplateThumbnailHeader = 3,
}

export const ReadOnlyRoles: number[] = [1, 2, 3, 4, 9];

export const VipConfirmationTextDefault =
  'I understand this is a VIP Upgrade and does not include a concert ticket. A separate concert ticket must be purchased to attend the meet and greet and show.  I also understand that the sales of all VIP Packages are final and are nonrefundable unless the event has been canceled.';
