import { encodeTiff, separateRgba } from "./separador.mjs";

const drop = document.getElementById("drop");
const fileInput = document.getElementById("file");
const exampleButton = document.getElementById("example");
const downloadButton = document.getElementById("download");
const statusEl = document.getElementById("status");
const stage = document.getElementById("stage");
const meta = document.getElementById("meta");

const controls = ["hue", "saturation", "coverage", "knockout", "minLight", "maxLight"];
const state = { canvas: null, name: "diseno" };
let previewTimer = 0;

const plates = [
  { id: "plateC", tint: [0, 164, 220] },
  { id: "plateM", tint: [214, 0, 126] },
  { id: "plateY", tint: [240, 214, 0] },
  { id: "plateK", tint: [20, 20, 20] },
  { id: "plateR", tint: [208, 18, 45] },
];

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("err", isError);
}

function readOptions() {
  return {
    hueWindow: Number(document.getElementById("hue").value),
    minSaturation: Number(document.getElementById("saturation").value) / 100,
    minLightness: Number(document.getElementById("minLight").value) / 100,
    maxLightness: Number(document.getElementById("maxLight").value) / 100,
    coverage: Number(document.getElementById("coverage").value) / 100,
    knockout: Number(document.getElementById("knockout").value) / 100,
  };
}

function syncLabels() {
  document.getElementById("hueValue").textContent = `${document.getElementById("hue").value}°`;
  document.getElementById("saturationValue").textContent = `${document.getElementById("saturation").value}%`;
  document.getElementById("coverageValue").textContent = `${document.getElementById("coverage").value}%`;
  document.getElementById("knockoutValue").textContent = `${document.getElementById("knockout").value}%`;
  document.getElementById("minLightValue").textContent = `${document.getElementById("minLight").value}%`;
  document.getElementById("maxLightValue").textContent = `${document.getElementById("maxLight").value}%`;
}

function canvasFromImage(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas;
}

function scaledCanvas(source, maxWidth) {
  const scale = Math.min(1, maxWidth / source.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function readCanvas(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { rgba: image.data, width: canvas.width, height: canvas.height };
}

function paintPlate(canvas, channels, width, height, index, tint) {
  const ctx = canvas.getContext("2d");
  canvas.width = width;
  canvas.height = height;
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  for (let i = 0, p = 0; i < channels.length; i += 5, p += 4) {
    const ink = channels[i + index] / 255;
    pixels[p] = Math.round(255 - ink * (255 - tint[0]));
    pixels[p + 1] = Math.round(255 - ink * (255 - tint[1]));
    pixels[p + 2] = Math.round(255 - ink * (255 - tint[2]));
    pixels[p + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

function paintComposite(canvas, channels, width, height) {
  const ctx = canvas.getContext("2d");
  canvas.width = width;
  canvas.height = height;
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  for (let i = 0, p = 0; i < channels.length; i += 5, p += 4) {
    const c = channels[i] / 255;
    const m = channels[i + 1] / 255;
    const y = channels[i + 2] / 255;
    const k = channels[i + 3] / 255;
    const s = channels[i + 4] / 255;
    let red = (1 - c) * (1 - k);
    let green = (1 - m) * (1 - k) * (1 - s);
    let blue = (1 - y) * (1 - k) * (1 - s);
    red = 1 - (1 - red) * (1 - s);
    pixels[p] = Math.round(red * 255);
    pixels[p + 1] = Math.round(green * 255);
    pixels[p + 2] = Math.round(blue * 255);
    pixels[p + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

function updatePreview() {
  if (!state.canvas) return;
  syncLabels();
  const preview = scaledCanvas(state.canvas, 560);
  const { rgba, width, height } = readCanvas(preview);
  const separated = separateRgba(rgba, width, height, readOptions());
  const coverage = separated.spotPixels / (width * height);
  paintComposite(document.getElementById("composite"), separated.channels, width, height);
  plates.forEach((plate, index) => {
    paintPlate(
      document.getElementById(plate.id),
      separated.channels,
      width,
      height,
      index,
      plate.tint
    );
  });
  stage.classList.add("has-image");
  meta.textContent = `${state.canvas.width} × ${state.canvas.height} px · la tinta roja cubre ${(coverage * 100).toFixed(1)}% de esta vista`;
  downloadButton.disabled = false;
}

function useCanvas(canvas, name) {
  state.canvas = canvas;
  state.name = name.replace(/\.png$/i, "") || "diseno";
  setStatus("");
  updatePreview();
}

function loadFile(file) {
  const isPng = file && (file.type === "image/png" || /\.png$/i.test(file.name));
  if (!isPng) {
    setStatus("Hace falta un archivo PNG.", true);
    return;
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    useCanvas(canvasFromImage(image), file.name);
    URL.revokeObjectURL(url);
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus("No se pudo leer ese PNG.", true);
  };
  image.src = url;
}

function drawExample() {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e10600";
  ctx.beginPath();
  ctx.arc(120, 150, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8d0000";
  ctx.fillRect(230, 70, 130, 170);
  ctx.fillStyle = "#0047ff";
  ctx.fillRect(390, 70, 130, 90);
  ctx.fillStyle = "#ff7a00";
  ctx.fillRect(390, 180, 130, 60);
  ctx.fillStyle = "#111111";
  ctx.font = "700 48px Segoe UI, sans-serif";
  ctx.fillText("DTF", 36, 320);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(560, 160, 48, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function downloadTiff() {
  if (!state.canvas) return;
  downloadButton.disabled = true;
  const previous = downloadButton.textContent;
  downloadButton.textContent = "Generando TIFF…";
  setStatus("Separando canales…");
  await new Promise((resolve) => setTimeout(resolve, 30));

  try {
    const { rgba, width, height } = readCanvas(state.canvas);
    const separated = separateRgba(rgba, width, height, readOptions());
    const dpi = Number(document.getElementById("dpi").value);
    const inverted = document.getElementById("polarity").value === "photoshop";
    const spotName = document.getElementById("spotName").value;
    const tiff = encodeTiff({ ...separated, dpi, spotName, inverted });
    const blob = new Blob([tiff], { type: "image/tiff" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `${state.name}-cmyk-rojo.tif`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    const coverage = (separated.spotPixels / (width * height)) * 100;
    const polarity = inverted ? "polaridad Photoshop" : "polaridad TIFF estándar";
    setStatus(
      `${link.download} · ${formatBytes(tiff.length)} · ${width}×${height} · ${dpi} dpi · 5 canales · ${polarity} · rojo ${coverage.toFixed(1)}%`
    );
  } catch (error) {
    setStatus(error.message || "No se pudo crear el TIFF.", true);
  } finally {
    downloadButton.disabled = false;
    downloadButton.textContent = previous;
  }
}

fileInput.addEventListener("change", () => {
  const [file] = fileInput.files || [];
  if (file) loadFile(file);
});

exampleButton.addEventListener("click", () => useCanvas(drawExample(), "ejemplo.png"));
downloadButton.addEventListener("click", downloadTiff);

["dragenter", "dragover"].forEach((eventName) => {
  drop.addEventListener(eventName, (event) => {
    event.preventDefault();
    drop.classList.add("over");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  drop.addEventListener(eventName, (event) => {
    event.preventDefault();
    drop.classList.remove("over");
  });
});

drop.addEventListener("drop", (event) => {
  const [file] = event.dataTransfer.files || [];
  if (file) loadFile(file);
});

window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());

for (const id of controls) {
  document.getElementById(id).addEventListener("input", () => {
    syncLabels();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, 80);
  });
}

document.getElementById("spotName").addEventListener("input", () => {
  const caption = document.querySelector("#plateR + figcaption");
  const name = document.getElementById("spotName").value.trim() || "Rojo";
  caption.textContent = `Tinta plana ${name}`;
});

syncLabels();
