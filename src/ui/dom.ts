export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
export function button(text: string, fn: () => void, className = "") {
  const b = element("button", className, text);
  b.type = "button";
  b.onclick = fn;
  return b;
}
export function select(
  values: string[],
  current: string,
  change: (value: string) => void,
) {
  const s = element("select");
  values.forEach((v) => {
    const o = element("option", "", v);
    o.value = v;
    s.append(o);
  });
  s.value = current;
  s.onchange = () => change(s.value);
  return s;
}
export function field(label: string, input: HTMLElement) {
  const l = element("label", "field");
  l.append(element("span", "", label), input);
  return l;
}
