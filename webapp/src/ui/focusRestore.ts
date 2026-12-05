// After a sheet closes, the focus goes back to what opened it only when nothing
// else took it in the meantime: it is on the page itself or still on the
// closed sheet.
export function focusIsFree(active: Element | null, body: Element | null, closed: Element | null) {
  return !active || active === body || !!closed?.contains(active);
}
