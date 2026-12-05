// Real input through CDP: touch on a phone viewport, the mouse on desktop.
import { sleep } from "./cdp.mjs";

const KEYS = { Escape: 27, Enter: 13 };

// The centre of the first fully visible match. "text=Label" matches a
// control by its aria-label or its text.
export function locate(session, selector) {
  return session.evaluate(`(() => {
    const spec = ${JSON.stringify(selector)};
    const text = spec.startsWith("text=") ? spec.slice(5) : null;
    const pool = text ? document.querySelectorAll("button, a, [role=tab], [role=button]") : document.querySelectorAll(spec);
    // The first match whose point is really on top, not under a bar or sheet.
    for (const e of pool) {
      const named = !text || e.getAttribute("aria-label") === text || e.innerText.trim() === text;
      const r = e.getBoundingClientRect();
      if (!named || r.width <= 0 || r.height <= 0) continue;
      const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
      const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 20), 1), innerHeight - 1);
      if (e.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return null;
  })()`);
}

export async function tapAt(session, point, phone) {
  if (phone) {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  await session.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
}

export async function tap(session, selector, phone) {
  const point = await locate(session, selector);
  if (!point) return false;
  await tapAt(session, point, phone);
  return true;
}

export async function press(session, key) {
  const code = KEYS[key] ?? 0;
  const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
  await session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
  await session.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

// A finger dragging the element's content one card to the left.
export async function swipe(session, selector) {
  const box = await session.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.8, y: r.top + r.height / 2, width: r.width };
  })()`);
  if (!box) return false;
  const steps = 10;
  const distance = box.width * 0.6;
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x, y: box.y }] });
  for (let i = 1; i <= steps; i += 1) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x - (distance * i) / steps, y: box.y }] });
    await sleep(16);
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  return true;
}
