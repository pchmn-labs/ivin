import type { FrameContents, FromFrame, FromPage } from "./messages.ts";

const query = new URLSearchParams(location.search);
const params = {
  case: query.get("case") ?? "",
  width: query.get("width") ?? "full",
  theme: query.get("theme") ?? "light",
};
let current = Math.max(0, Number.parseInt(query.get("v") ?? "1", 10) - 1 || 0);

const frame = document.querySelector("iframe")!;
const picker = document.querySelector<HTMLElement>(".proto-picker")!;
const highlight = picker.querySelector<HTMLElement>(".proto-picker-highlight")!;
const cases = document.querySelector<HTMLSelectElement>('[name="case"]')!;
let items: ReadonlyArray<HTMLButtonElement> = [];

const search = () => `?${new URLSearchParams({ v: String(current + 1), ...params })}`;
const moveHighlight = () => {
  const item = items[current];
  if (item === undefined) return;
  highlight.style.width = `${item.offsetWidth}px`;
  highlight.style.transform = `translateX(${item.offsetLeft}px)`;
};
const mark = () => {
  items.forEach((item, i) => {
    item.toggleAttribute("data-active", i === current);
    if (i === current) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  });
  moveHighlight();
  history.replaceState(null, "", search());
};
const mount = () =>
  frame.contentWindow?.postMessage({ v: current + 1 } satisfies FromPage, location.origin);
const resize = () => {
  frame.style.width = params.width === "full" ? "100%" : `${params.width}px`;
};
const load = () => {
  frame.src = `./frame.html${search()}`;
};
const setActive = (i: number) => {
  if (items.length === 0) return;
  current = (i + items.length) % items.length;
  mark();
  mount();
};

const showContents = ({ variants, cases: listed }: FrameContents) => {
  if (current >= variants.length) current = 0;
  items = variants.map((name, i) => {
    const item = document.createElement("button");
    item.className = "proto-picker-item";
    item.textContent = name;
    item.addEventListener("click", () => setActive(i));
    return item;
  });
  picker.querySelector(".proto-picker-divider")!.before(...items);
  cases.replaceChildren(...listed.map(({ id, label }) => new Option(label, id)));
  if (!listed.some(({ id }) => id === params.case)) params.case = listed[0]!.id;
  cases.value = params.case;
  mark();
  requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute("data-ready", "")));
};

const press = (key: string) => {
  const number = Number.parseInt(key, 10);
  if (number >= 1 && number <= items.length) setActive(number - 1);
  else if (key === "ArrowRight") setActive(current + 1);
  else if (key === "ArrowLeft") setActive(current - 1);
  else if (key === "r" || key === "R") mount();
};
addEventListener("keydown", (event) => {
  if ((event.target as Element).matches("input, textarea, select")) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  press(event.key);
});
addEventListener("message", (event: MessageEvent<FromFrame>) => {
  if (event.source !== frame.contentWindow) return;
  if ("key" in event.data) press(event.data.key);
  else if ("contents" in event.data && items.length === 0) showContents(event.data.contents);
});
addEventListener("resize", moveHighlight);
picker.querySelector(".proto-picker-replay")!.addEventListener("click", mount);
for (const select of document.querySelectorAll("select")) {
  const key = select.name as keyof typeof params;
  select.value = params[key];
  select.addEventListener("change", () => {
    params[key] = select.value;
    mark();
    if (key === "width") resize();
    else load();
  });
}
resize();
load();
