function getStartOfDay(dateValue = new Date()) {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return date;
}

function getEndOfDay(dateValue = new Date()) {
  const date = getStartOfDay(dateValue);
  date.setDate(date.getDate() + 1);
  return date;
}

function getStartOfWeek(dateValue = new Date()) {
  const date = getStartOfDay(dateValue);
  const dayOfWeek = date.getDay();
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday);
  return date;
}

function getStartOfMonth(dateValue = new Date()) {
  const date = getStartOfDay(dateValue);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addDays(dateValue, days) {
  const date = new Date(dateValue);
  date.setDate(date.getDate() + days);
  return date;
}

function addMonths(dateValue, months) {
  const date = new Date(dateValue);
  return new Date(
    date.getFullYear(),
    date.getMonth() + months,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds()
  );
}

function parseDateValue(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue) {
    return null;
  }

  const parsedDate = new Date(trimmedValue);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return getStartOfDay(parsedDate);
}

function buildSelectedRange({ startDate, endDate }) {
  const start = parseDateValue(startDate);
  const endDay = parseDateValue(endDate);

  if (!start || !endDay) {
    return null;
  }

  const end = addDays(endDay, 1);
  if (start >= end) {
    return null;
  }

  return { start, end };
}

function buildNamedRanges(now = new Date()) {
  const todayStart = getStartOfDay(now);
  const tomorrowStart = getEndOfDay(now);
  const yesterdayStart = addDays(todayStart, -1);
  const thisWeekStart = getStartOfWeek(now);
  const lastWeekStart = addDays(thisWeekStart, -7);
  const thisMonthStart = getStartOfMonth(now);
  const nextMonthStart = addMonths(thisMonthStart, 1);
  const thisSixMonthsStart = getStartOfMonth(addMonths(now, -5));
  const lastSixMonthsStart = getStartOfMonth(addMonths(now, -11));
  const lastSixMonthsEnd = getStartOfMonth(addMonths(now, -5));

  return {
    today: { start: todayStart, end: tomorrowStart },
    yesterday: { start: yesterdayStart, end: todayStart },
    thisWeek: { start: thisWeekStart, end: tomorrowStart },
    lastWeek: { start: lastWeekStart, end: thisWeekStart },
    thisMonth: { start: thisMonthStart, end: nextMonthStart },
    this6Months: { start: thisSixMonthsStart, end: tomorrowStart },
    last6Months: { start: lastSixMonthsStart, end: lastSixMonthsEnd },
    complete: { start: null, end: null },
  };
}

module.exports = {
  buildSelectedRange,
  buildNamedRanges,
};
