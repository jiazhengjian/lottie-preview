const els = {
  homePage: document.querySelector("#homePage"),
  workPage: document.querySelector("#workPage"),
  fileInput: document.querySelector("#fileInput"),
  homeDropZone: document.querySelector("#homeDropZone"),
  sideDropZone: document.querySelector("#sideDropZone"),
  fileList: document.querySelector("#fileList"),
  previewTitle: document.querySelector("#previewTitle"),
  stage: document.querySelector("#stage"),
  lottieView: document.querySelector("#lottieView"),
  bgColor: document.querySelector("#bgColor"),
  playBtn: document.querySelector("#playBtn"),
  playIcon: document.querySelector("#playIcon"),
  loopBtn: document.querySelector("#loopBtn"),
  loopIcon: document.querySelector("#loopIcon"),
  progress: document.querySelector("#progress"),
  speed: document.querySelector("#speed"),
  speedValue: document.querySelector("#speedValue"),
  assetList: document.querySelector("#assetList"),
};

const icons = {
  play: "./网页素材/icon-播放.svg",
  pause: "./网页素材/icon-暂停.svg",
  loop: "./网页素材/icon-循环.svg",
  noLoop: "./网页素材/icon-不循环.svg",
  delete: "./网页素材/icon-删除.svg",
};

let files = [];
let selectedId = null;
let animation = null;
let currentObjectUrls = [];
let isPlaying = false;
let isLooping = true;
let progressSeeking = false;
let activeAnimationSize = null;

els.stage.style.backgroundColor = els.bgColor.value;
els.playIcon.src = icons.play;
els.loopIcon.src = icons.loop;
updateRangeFill(els.progress);
updateRangeFill(els.speed);

window.addEventListener("resize", () => {
  fitLottieToStage();
});

els.fileInput.addEventListener("change", () => {
  handleFiles([...els.fileInput.files]);
  els.fileInput.value = "";
});

els.sideDropZone.addEventListener("click", () => els.fileInput.click());

for (const dropZone of [els.homeDropZone, els.sideDropZone]) {
  ["dragenter", "dragover"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.add("dragging");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.remove("dragging");
    });
  });

  dropZone.addEventListener("drop", (event) => {
    handleFiles([...event.dataTransfer.files]);
  });
}

els.bgColor.addEventListener("input", () => {
  els.stage.style.backgroundColor = els.bgColor.value;
});

els.playBtn.addEventListener("click", () => {
  if (!animation) return;
  isPlaying ? pauseAnimation() : playAnimation();
});

els.loopBtn.addEventListener("click", () => {
  isLooping = !isLooping;
  els.loopIcon.src = isLooping ? icons.loop : icons.noLoop;
  if (animation) animation.loop = isLooping;
});

els.speed.addEventListener("input", () => {
  const speed = Number(els.speed.value);
  els.speedValue.textContent = `${speed}x`;
  updateRangeFill(els.speed);
  if (animation) animation.setSpeed(speed);
});

els.progress.addEventListener("input", () => {
  if (!animation) return;
  progressSeeking = true;
  const frame = (Number(els.progress.value) / 1000) * animation.totalFrames;
  updateRangeFill(els.progress);
  animation.goToAndStop(frame, true);
});

els.progress.addEventListener("change", () => {
  progressSeeking = false;
  if (animation && isPlaying) animation.play();
});

async function handleFiles(inputFiles) {
  const accepted = inputFiles.filter((file) => /\.(json|zip)$/i.test(file.name));

  if (!accepted.length) return;

  showWorkPage();

  for (const file of accepted) {
    const item = createPendingFile(file);
    files.unshift(item);
    selectedId = item.id;
    renderFileList();

    try {
      ensureLottie();
      const result = await parseInputFile(file);
      item.animationData = result.animationData;
      item.assets = result.assets;
      item.meta = getAnimationMeta(file, result.animationData);
      item.status = "ready";
    } catch (error) {
      console.error(error);
      item.status = "error";
      item.error = error.message || "文件解析失败";
    }

    selectedId = item.id;
    renderFileList();
    renderSelectedFile();
  }
}

function showWorkPage() {
  els.homePage.classList.add("hidden");
  els.workPage.classList.remove("hidden");
}

function createPendingFile(file) {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    file,
    meta: { size: formatBytes(file.size), width: "未知", height: "未知", duration: "未知" },
    assets: [],
    animationData: null,
    status: "loading",
    objectUrls: [],
  };
}

function renderFileList() {
  if (!files.length) {
    els.fileList.innerHTML = `<div class="empty-copy">还没有上传文件</div>`;
    return;
  }

  els.fileList.innerHTML = files
    .map((item) => {
      const active = item.id === selectedId ? " active" : "";
      const statusLine = item.status === "error" ? escapeHtml(item.error) : `时长：${item.meta.duration}`;
      return `
        <article class="file-card${active}" data-file-id="${item.id}">
          <div class="file-card-head">
            <div class="file-title" title="${escapeHtml(item.file.name)}">${escapeHtml(item.file.name)}</div>
            <button class="delete-file" type="button" aria-label="删除文件" data-delete-id="${item.id}">
              <img src="${icons.delete}" alt="">
            </button>
          </div>
          <div class="file-meta">
            <span>大小：${item.meta.size}</span>
            <span>画布：${item.meta.width} x ${item.meta.height} px</span>
            <span>${statusLine}</span>
          </div>
        </article>
      `;
    })
    .join("");

  els.fileList.querySelectorAll("[data-file-id]").forEach((card) => {
    card.addEventListener("click", () => {
      selectedId = card.dataset.fileId;
      renderFileList();
      renderSelectedFile();
    });
  });

  els.fileList.querySelectorAll("[data-delete-id]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteFile(button.dataset.deleteId);
    });
  });
}

function deleteFile(id) {
  const target = files.find((item) => item.id === id);
  if (target) target.objectUrls.forEach((url) => URL.revokeObjectURL(url));

  files = files.filter((item) => item.id !== id);
  selectedId = files[0]?.id || null;
  renderFileList();
  renderSelectedFile();

  if (!files.length) {
    resetPreview();
  }
}

function renderSelectedFile() {
  const item = files.find((entry) => entry.id === selectedId);

  if (!item || item.status !== "ready") {
    if (!item) resetPreview();
    return;
  }

  releaseObjectUrls();
  currentObjectUrls = item.objectUrls;
  els.previewTitle.textContent = item.file.name;
  renderAnimation(item.animationData);
  renderAssets(item.assets);
}

function resetPreview() {
  if (animation) {
    animation.destroy();
    animation = null;
  }

  releaseObjectUrls();
  isPlaying = false;
  activeAnimationSize = null;
  els.previewTitle.textContent = "未选择文件";
  els.lottieView.innerHTML = "";
  els.playIcon.src = icons.play;
  els.progress.value = 0;
  updateRangeFill(els.progress);
  enableControls(false);
  renderAssets([]);
}

function ensureLottie() {
  if (!window.lottie) {
    throw new Error("Lottie 播放库未加载。请联网后刷新页面再试。");
  }
}

function parseInputFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  return extension === "zip" ? parseZip(file) : parseJson(file);
}

async function parseJson(file) {
  const text = await file.text();
  const animationData = JSON.parse(text);
  const assets = extractJsonAssets(animationData);
  return { animationData, assets };
}

async function parseZip(file) {
  if (!window.JSZip) {
    throw new Error("ZIP 解析库未加载。请联网后刷新页面再试。");
  }

  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir && !isSystemFile(entry.name));
  const jsonEntry = findAnimationJson(entries);

  if (!jsonEntry) {
    throw new Error("ZIP 中没有找到 Lottie JSON 文件。");
  }

  const animationData = JSON.parse(await jsonEntry.async("string"));
  const imageEntries = entries.filter((entry) => isImagePath(entry.name));
  const imageMap = await createImageMap(imageEntries);
  const assets = mapZipAssets(animationData, imageMap);

  return { animationData, assets };
}

function findAnimationJson(entries) {
  const jsonEntries = entries.filter((entry) => entry.name.toLowerCase().endsWith(".json"));
  return jsonEntries.find((entry) => /data|animation|lottie/i.test(entry.name)) || jsonEntries[0];
}

async function createImageMap(imageEntries) {
  const map = new Map();

  for (const entry of imageEntries) {
    const blob = await entry.async("blob");
    const url = URL.createObjectURL(blob);
    const selected = files.find((item) => item.id === selectedId);
    if (selected) selected.objectUrls.push(url);

    const normalized = normalizePath(entry.name);
    const value = { name: entry.name, url, size: blob.size };
    map.set(normalized, value);
    map.set(fileNameOnly(normalized), value);
  }

  return map;
}

function mapZipAssets(animationData, imageMap) {
  const assets = [];

  for (const asset of animationData.assets || []) {
    if (!asset.p || !isImagePath(asset.p)) continue;

    const candidates = [
      normalizePath(`${asset.u || ""}${asset.p}`),
      normalizePath(asset.p),
      fileNameOnly(asset.p),
    ];
    const match = candidates.map((candidate) => imageMap.get(candidate)).find(Boolean);

    if (match) {
      asset.u = "";
      asset.p = match.url;
      assets.push({ name: match.name, src: match.url, size: match.size });
    }
  }

  return dedupeAssets(assets);
}

function extractJsonAssets(animationData) {
  return (animationData.assets || [])
    .filter((asset) => asset.p && isImagePath(asset.p))
    .map((asset) => ({
      name: `${asset.u || ""}${asset.p}`,
      src: asset.p.startsWith("data:") ? asset.p : "",
      size: 0,
    }))
    .filter((asset) => asset.src);
}

function renderAnimation(animationData) {
  if (animation) animation.destroy();

  els.lottieView.innerHTML = "";
  const width = Number(animationData.w) || 1;
  const height = Number(animationData.h) || 1;
  activeAnimationSize = { width, height };
  fitLottieToStage();

  animation = lottie.loadAnimation({
    container: els.lottieView,
    renderer: "svg",
    rendererSettings: {
      preserveAspectRatio: "xMidYMid meet",
    },
    loop: isLooping,
    autoplay: true,
    animationData,
  });

  animation.setSpeed(Number(els.speed.value));
  enableControls(true);
  playAnimation();

  animation.addEventListener("DOMLoaded", () => {
    const svg = els.lottieView.querySelector("svg");
    if (svg) {
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
    }
    fitLottieToStage();
  });

  animation.addEventListener("enterFrame", () => {
    if (progressSeeking || !animation.totalFrames) return;
    els.progress.value = Math.round((animation.currentFrame / animation.totalFrames) * 1000);
    updateRangeFill(els.progress);
  });

  animation.addEventListener("complete", () => {
    if (!isLooping) pauseAnimation();
  });
}

function renderAssets(assets) {
  if (!assets.length) {
    els.assetList.innerHTML = `<div class="empty-copy">没有检测到图片素材</div>`;
    return;
  }

  els.assetList.innerHTML = assets
    .map((asset) => `
      <article class="asset-item">
        <div class="asset-thumb"><img src="${asset.src}" alt=""></div>
        <div class="asset-info">
          <div class="asset-name" title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</div>
          <div>${asset.size ? formatBytes(asset.size) : "JSON 内嵌图片"}</div>
        </div>
      </article>
    `)
    .join("");
}

function getAnimationMeta(file, animationData) {
  const duration =
    animationData.fr && animationData.op
      ? `${(Math.max(0, animationData.op - (animationData.ip || 0)) / animationData.fr).toFixed(2)}s`
      : "未知";

  return {
    size: formatBytes(file.size),
    width: animationData.w || "未知",
    height: animationData.h || "未知",
    duration,
  };
}

function playAnimation() {
  animation.play();
  isPlaying = true;
  els.playIcon.src = icons.pause;
}

function pauseAnimation() {
  animation.pause();
  isPlaying = false;
  els.playIcon.src = icons.play;
}

function enableControls(enabled) {
  els.progress.disabled = !enabled;
  els.speed.disabled = !enabled;
}

function fitLottieToStage() {
  if (!activeAnimationSize) return;

  const stageRect = els.stage.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height) return;

  const availableWidth = stageRect.width;
  const availableHeight = stageRect.height;
  const animationAspect = activeAnimationSize.width / activeAnimationSize.height;
  const stageAspect = availableWidth / availableHeight;

  let width;
  let height;

  if (stageAspect > animationAspect) {
    height = availableHeight;
    width = height * animationAspect;
  } else {
    width = availableWidth;
    height = width / animationAspect;
  }

  els.lottieView.style.width = `${Math.floor(width)}px`;
  els.lottieView.style.height = `${Math.floor(height)}px`;
}

function updateRangeFill(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value || 0);
  const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
  input.style.setProperty("--range-fill", `${Math.max(0, Math.min(100, percent))}%`);
}

function releaseObjectUrls() {
  currentObjectUrls = [];
}

function dedupeAssets(assets) {
  const seen = new Set();
  return assets.filter((asset) => {
    const key = `${asset.name}-${asset.src}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isImagePath(path) {
  return /^data:image\//i.test(path || "") || /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(path || "");
}

function isSystemFile(path) {
  const normalized = normalizePath(path);
  return normalized.startsWith("__MACOSX/") || normalized.split("/").some((part) => part.startsWith("._"));
}

function normalizePath(path) {
  return String(path || "").replace(/\\/g, "/").replace(/^\.?\//, "");
}

function fileNameOnly(path) {
  return normalizePath(path).split("/").pop();
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
