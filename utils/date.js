function getStartOfDay(dateValue = new Date()) {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return date;
}

function formatDayKeyFromDateParts(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDayKey(dateValue) {
  if (!dateValue) {
    return null;
  }

  const parts = String(dateValue).split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) {
    return null;
  }

  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

function addDays(dateValue, days) {
  const date = new Date(dateValue);
  date.setDate(date.getDate() + days);
  return date;
}

function getDayKey(dateValue) {
  return formatDayKeyFromDateParts(getStartOfDay(dateValue));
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
  const requestedDate = dateValue ? parseDayKey(dateValue) : new Date();
  const baseDate = !requestedDate || Number.isNaN(requestedDate.getTime()) ? new Date() : requestedDate;
  const start = getStartOfDay(baseDate);
  const end = addDays(start, 1);

  return { start, end };
}

module.exports = {
  getStartOfDay,
  addDays,
  getDayKey,
  parseDayKey,
  getDateRangeForRecentDays,
  getDateBoundsFromQuery,
};
