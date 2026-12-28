const $ = (id) => document.getElementById(id);
const MAX_BYTES = 50 * 1024 * 1024;
const form = $("form");
let stitches = [];
let current = null; // the stitch being viewed or edited
let gridUrls = [];
let viewerUrl = null;

const isVideo = (blob) => blob.type.startsWith("video/");

// A small knitted pattern, shown when a stitch has no photo.
function woolPicture() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 120 90");
  svg.setAttribute("class", "pic");
  svg.setAttribute("aria-hidden", "true");
  let d = "";
  for (let y = -6; y < 90; y += 14) for (let x = 0; x < 120; x += 20) d += `M${x + 3} ${y}l7 12l7 -12`;
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", d);
  path.setAttribute("style", "fill:none;stroke:var(--wool-line);stroke-width:5;stroke-linecap:round;stroke-linejoin:round");
  svg.append(path);
  return svg;
}

function mediaElement(blob, url, full) {
  const element = document.createElement(isVideo(blob) ? "video" : "img");
  if (isVideo(blob)) {
    element.controls = full;
    element.muted = !full;
    element.playsInline = true;
    element.preload = "metadata";
  } else {
    element.alt = "";
  }
  element.src = url;
  return element;
}

function render() {
  gridUrls.forEach((url) => URL.revokeObjectURL(url));
  gridUrls = [];
  const words = $("search").value.trim().toLowerCase();
  const shown = stitches
    .filter((s) => `${s.name} ${s.abbr}`.toLowerCase().includes(words))
    .sort((a, b) => a.name.localeCompare(b.name));

  $("status").textContent = shown.length ? ""
    : stitches.length ? "No stitch matches your search."
    : "Your library is empty. Add the first stitch you want to remember.";

  $("grid").replaceChildren(...shown.map((stitch) => {
    let picture;
    if (stitch.media) {
      const url = URL.createObjectURL(stitch.media);
      gridUrls.push(url);
      picture = mediaElement(stitch.media, url, false);
      picture.className = "pic";
    } else {
      picture = woolPicture();
    }
    const name = document.createElement("strong");
    name.textContent = stitch.name;
    const abbr = document.createElement("span");
    abbr.className = "abbr";
    abbr.textContent = stitch.abbr;
    const text = document.createElement("span");
    text.className = "text";
    text.append(name, abbr);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card";
    card.append(picture, text);
    card.onclick = () => view(stitch);
    const item = document.createElement("li");
    item.append(card);
    return item;
  }));
}

async function reload() {
  try {
    stitches = await store.list();
    render();
  } catch {
    $("status").textContent = "Your stitches can’t be opened. Private browsing can cause this, so try a normal window.";
  }
}

function view(stitch) {
  current = stitch;
  if (stitch.media) {
    viewerUrl = URL.createObjectURL(stitch.media);
    $("v-media").replaceChildren(mediaElement(stitch.media, viewerUrl, true));
  }
  $("v-name").textContent = stitch.name;
  $("v-abbr").textContent = stitch.abbr;
  $("v-notes").textContent = stitch.notes;
  $("v-link").hidden = !stitch.link;
  if (stitch.link) $("v-link").href = stitch.link;
  $("viewer").showModal();
}

$("viewer").onclose = () => {
  $("v-media").replaceChildren(); // also stops a playing video
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = null;
};

function edit(stitch) {
  current = stitch;
  form.reset();
  $("e-error").textContent = "";
  $("e-title").textContent = stitch ? "Edit stitch" : "Add a stitch";
  $("keep-row").hidden = !stitch?.media;
  for (const field of ["name", "abbr", "notes", "link"]) form.elements[field].value = stitch?.[field] ?? "";
  $("editor").showModal();
}

form.onsubmit = async (event) => {
  event.preventDefault();
  const fields = form.elements;
  const file = fields.media.files[0];
  const link = fields.link.value.trim();
  const fail = (message) => { $("e-error").textContent = message; };
  if (!fields.name.value.trim()) return fail("Give the stitch a name.");
  if (link && !/^https?:\/\//i.test(link)) return fail("The link must start with https:// or http://.");
  if (file && !/^(image|video)\//.test(file.type)) return fail("Choose a photo or a video.");
  if (file && file.size > MAX_BYTES) return fail("This file is over 50 MB. Choose a shorter video.");

  $("e-save").disabled = true;
  try {
    await store.save({
      id: current?.id ?? Date.now().toString(36) + Math.random().toString(36).slice(2),
      name: fields.name.value.trim(),
      abbr: fields.abbr.value.trim(),
      notes: fields.notes.value.trim(),
      link,
      media: file ?? (fields.remove.checked ? null : current?.media ?? null),
    });
    $("editor").close();
    $("search").value = "";
    await reload();
  } catch {
    fail("The stitch wasn’t saved. This browser may be out of space, so try a smaller file.");
  } finally {
    $("e-save").disabled = false;
  }
};

$("add").onclick = () => edit(null);
$("search").oninput = render;
$("v-close").onclick = () => $("viewer").close();
$("v-edit").onclick = () => { $("viewer").close(); edit(current); };
$("e-cancel").onclick = () => $("editor").close();
$("v-delete").onclick = () => {
  $("c-text").textContent = `Delete “${current.name}”?`;
  $("confirm").showModal();
};
$("c-no").onclick = () => $("confirm").close();
$("c-yes").onclick = async () => {
  try {
    await store.remove(current.id);
    $("confirm").close();
    $("viewer").close();
    await reload();
  } catch {
    $("c-text").textContent = "The stitch wasn’t deleted. Try again.";
  }
};

reload();
