/** Original vector UI glyphs; no controller-brand artwork. */
export function glyph(kind: "dpad" | "View" | "Menu") {
  const ns = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", kind === "dpad" ? "0 0 100 100" : "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("glyph");
  const path = (d: string, stroke: string, fill = "none", width = "2") => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    p.setAttribute("stroke", stroke);
    p.setAttribute("fill", fill);
    p.setAttribute("stroke-width", width);
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    svg.append(p);
  };
  if (kind === "dpad") {
    path(
      "M40 1H60Q67 1 67 8V28Q67 33 72 33H92Q99 33 99 40V60Q99 67 92 67H72Q67 67 67 72V92Q67 99 60 99H40Q33 99 33 92V72Q33 67 28 67H8Q1 67 1 60V40Q1 33 8 33H28Q33 33 33 28V8Q33 1 40 1Z",
      "#667078",
      "#202629",
      ".9",
    );
    path("M50 12V23M50 77V88M12 50H23M77 50H88", "#b8f570", "none", "2");
  } else if (kind === "Menu") path("M6 8H26M6 16H26M6 24H26", "currentColor");
  else {
    path("M21 12V5H4V22H11", "currentColor");
    path("M12 13H28V29H12Z", "currentColor");
  }
  return svg;
}
