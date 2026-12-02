export function getMetaInsightsSince(until: Date, allTime: boolean, days: number) {
  const since = new Date(until);
  if (allTime) {
    since.setUTCMonth(since.getUTCMonth() - 37);
  } else {
    since.setUTCDate(since.getUTCDate() - days + 1);
  }
  return since;
}
