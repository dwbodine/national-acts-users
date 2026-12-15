import moment from 'moment-timezone';

export const getVipAutoDisableTime = (eventDate: string, time: Date, timezone: string): string =>
  moment
    .tz(`${eventDate.slice(0, 10)} ${moment(time).format('HH:mm')}`, 'YYYY-MM-DD HH:mm', timezone)
    .utc()
    .toISOString();

export const getVipAutoDisablePickerValue = (utcTime: string, timezone: string): Date => {
  const localTime = moment.utc(utcTime).tz(timezone);
  return moment().startOf('day').hours(localTime.hours()).minutes(localTime.minutes()).toDate();
};
