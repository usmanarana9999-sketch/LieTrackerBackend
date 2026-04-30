function getStartOfDay(dateValue = new Date()) {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(dateValue, days) {
  const date = new Date(dateValue);
  date.setDate(date.getDate() + days);
  return date;
}

function getDayKey(dateValue) {
  return getStartOfDay(dateValue).toISOString().slice(0, 10);
}

function getDateRangeForRecentDays(days) {
  const todayStart = getStartOfDay(new Date());
  const rangeStart = addDays(todayStart, -(days - 1));
  const rangeEnd = addDays(todayStart, 1);

  return {
    todayStart,
    yesterdayStart: addDays(todayStart, -1),
    weekStart: addDays(todayStart, -6),
    rangeStart,
    rangeEnd,
  };
}

function getDateBoundsFromQuery(dateValue) {
  const requestedDate = dateValue ? new Date(`${dateValue}T00:00:00`) : new Date();
  const baseDate = Number.isNaN(requestedDate.getTime()) ? new Date() : requestedDate;
  const start = getStartOfDay(baseDate);
  const end = addDays(start, 1);

  return { start, end };
}

module.exports = {
  getStartOfDay,
  addDays,
  getDayKey,
  getDateRangeForRecentDays,
  getDateBoundsFromQuery,
};
