const paths = {
  folder: "M2 6h7l2 2h11v12H2z",
  library: "M3 4h5v16H3z M11 4v16 M15 6l4-1 3 14-4 1z",
  plus: "M12 4v16 M4 12h16",
  minus: "M4 12h16",
  more: "M4 12h1 M11.5 12h1 M19 12h1",
  chevronR: "m9 5 7 7-7 7",
  down: "m5 9 7 7 7-7",
  monitor: "M2 4h20v13H2z M9 21h6 M12 17v4",
  expand: "M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",
  grid: "M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18",
  guides: "M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M9 12h6 M12 9v6",
  pointer: "m5 3 14 10-7 1-3 7z",
  move: "M12 2v20 M2 12h20 m-13-7 3-3 3 3 m4 4 3 3-3 3 m-10 4 3 3 3-3 M5 9l-3 3 3 3",
  rotate: "M4 11a8 8 0 1 1 2 7 M3 5v7h7",
  scale: "M3 12V3h9 M3 3l8 8 M10 14v7h11V10h-7",
  anchor: "M12 3v18 M3 12h18 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  pen: "m3 21 3-11 11-7 4 4-7 11z M3 21l8-8 M11 11h2v2h-2z",
  pin: "m7 3 11 5-3 2-2 6-3-1-4 6 2-8-3-1 4-5z",
  keyboard: "M2 5h20v14H2z M5 9h1 m3 0h1 m3 0h1 m3 0h1 M6 14h2 m2 0h7",
  camera: "M2 6h13v12H2z m13 4 7-4v12l-7-4",
  play: "m7 4 12 8-12 8z",
  pause: "M7 5h3v14H7z M14 5h3v14h-3z",
  prev: "m15 6-7 6 7 6 M5 6v12",
  next: "m9 6 7 6-7 6 M19 6v12",
  loop: "m17 3 4 4-4 4 M3 12V9a2 2 0 0 1 2-2h15 M7 21l-4-4 4-4 M21 12v3a2 2 0 0 1-2 2H4",
  download: "M12 3v11 m-5-5 5 5 5-5 M3 15v6h18v-6",
  sliders:
    "M3 6h7 m4 0h7 M3 12h11 m4 0h3 M3 18h2 m4 0h12 M10 3v6 M14 9v6 M6 15v6",
  text: "M3 5h18 M12 5v15 M8 20h8 M3 5v3 M21 5v3",
  solid: "m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",
  shape: "M4 4h16v16H4z",
  particles:
    "m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z M18 16l1 3 3 1-3 1-1 2-1-2-2-1 2-1z",
  light: "M8 14a6 6 0 1 1 8 0l-1 3H9z M9 20h6 M12 1v1 M2 8h2 M20 8h2",
  audio:
    "M9 17V5l11-2v12 M9 8l11-2 M9 17c0 4-7 5-7 2s7-5 7-2 M20 15c0 4-7 5-7 2s7-5 7-2",
  comp: "M3 4h18v16H3z M3 8h18 M7 4l3 4 M14 4l3 4",
  null: "M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M9 12h6 M12 9v6",
  adjust: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 3v18",
  field:
    "M12 12c0-4 7-4 7 1 0 7-13 7-13-2 0-11 18-10 18 2 M3 17c-3-5-1-11 2-14",
  timeline: "M3 4v16h19 M6 7h11 M10 12h11 M6 17h7",
  curve: "M3 3v17h18 M5 16C13 16 9 7 20 5",
  nodes: "M2 8h6v6H2z M16 2h6v6h-6z M16 16h6v6h-6z M8 11h4V5h4 M12 11v8h4",
  magnet: "M4 4v10a8 8 0 0 0 16 0V4h-5v10a3 3 0 0 1-6 0V4z M4 9h5 M15 9h5",
  clock: "M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 9v5l3 2 M9 2h6 M12 2v3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  lock: "M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4",
  open: "M5 10h14v11H5z M8 10V6a4 4 0 0 1 7-3",
  volume: "M3 9h4l5-5v16l-5-5H3z M16 8c3 2 3 6 0 8 M19 5c5 4 5 10 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3z M16 9l6 6 M22 9l-6 6",
  diamond: "m12 3 9 9-9 9-9-9z",
  layers: "m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5",
  file: "M5 2h9l5 5v15H5z M14 2v6h5",
  settings: "M4 6h16 M7 12h10 M9 18h6",
  link: "m9 15 6-6 M7 13l-2 2a3 3 0 0 0 4 4l4-4 M11 9l4-4a3 3 0 0 1 4 4l-2 2",
  check: "m4 12 5 5L20 6",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9 9c0-5 9-3 5 1l-2 2v2 M12 17h.1",
  ellipse: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  undo: "m8 4-6 5 6 5 M3 9h11a6 6 0 0 1 0 12",
  redo: "m16 4 6 5-6 5 M21 9H10a6 6 0 0 0 0 12",
  trash: "M4 6h16 M8 6V3h8v3 M6 6l1 15h10l1-15",
  mesh: "M3 19 11 3l10 16z M3 19l10-5 8 5 M11 3l2 11",
  bolt: "m14 2-11 12h8l-1 8 11-13h-8z",
  soundwave: "M3 10v4 M7 6v12 M12 2v20 M17 7v10 M21 10v4",
};
document.querySelector("#symbols").innerHTML = Object.entries(paths)
  .map(
    ([id, p]) =>
      '<symbol id="i-' +
      id +
      '" viewBox="0 0 24 24"><path d="' +
      p +
      '"/></symbol>',
  )
  .join("");
export const ic = (name) =>
  '<svg class="ic" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
document
  .querySelectorAll("[data-i]")
  .forEach((e) => (e.innerHTML = ic(e.dataset.i)));
export function icons(root = document) {
  root
    .querySelectorAll("[data-i]")
    .forEach((e) => (e.innerHTML = ic(e.dataset.i)));
}
