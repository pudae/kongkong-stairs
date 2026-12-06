// "YYYY-MM-DD" in the device's local time. Daily stairs and daily missions change at local midnight.
export function todayKey(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
