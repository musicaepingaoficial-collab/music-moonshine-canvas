export function getMetaInsightsSince(until: Date, allTime: boolean, days: number) {
  const since = new Date(until);
  if (allTime) {
    since.setUTCMonth(since.getUTCMonth() - 37);
  } else {
    since.setUTCDate(since.getUTCDate() - days + 1);
  }
  return since;
}

const fortalezaDate = (date: Date) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Fortaleza",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(date);

export function isMetaInsightsRangeAllowed(since: Date, until: Date) {
  const untilDay = new Date(`${fortalezaDate(until)}T12:00:00.000Z`);
  const earliestDay = new Date(untilDay);
  earliestDay.setUTCMonth(earliestDay.getUTCMonth() - 37);
  return fortalezaDate(since) >= earliestDay.toISOString().slice(0, 10);
}
