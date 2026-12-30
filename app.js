const $ = (id) => document.getElementById(id);
const MAX_BYTES = 50 * 1024 * 1024;
const form = $("form");
let stitches = [];
let current = null; // the stitch being viewed or edited
let userId = null;

const isVideo = (stitch) => stitch.media_type?.startsWith("video/");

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

function mediaElement(stitch, full) {
  const element = document.createElement(isVideo(stitch) ? "video" : "img");
  if (isVideo(stitch)) {
    element.controls = full;
    element.muted = !full;
    element.playsInline = true;
    element.preload = "metadata";
  } else {
    element.alt = "";
  }
  element.src = stitch.mediaUrl;
  return element;
}

function render() {
  const words = $("search").value.trim().toLowerCase();
  const shown = stitches
    .filter((s) => `${s.name} ${s.abbr}`.toLowerCase().includes(words))
    .sort((a, b) => a.name.localeCompare(b.name));

  $("status").textContent = shown.length ? ""
    : stitches.length ? "No stitch matches your search."
    : "Your library is empty. Add the first stitch you want to remember.";

  $("grid").replaceChildren(...shown.map((stitch) => {
    let picture;
    if (stitch.mediaUrl) {
      picture = mediaElement(stitch, false);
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
  const askedBy = userId;
  try {
    const found = await store.list();
    if (askedBy !== userId) return; // signed out while loading
    stitches = found;
    render();
    if (openId) renderProjects(); // rows link to stitches
  } catch {
    if (askedBy !== userId) return;
    $("grid").replaceChildren();
    $("status").textContent = "Your stitches didn’t load. Check your internet connection, then reload the page. If it keeps failing, your Supabase project may be paused.";
  }
}

async function view(stitch) {
  current = stitch;
  $("v-media").replaceChildren();
  $("v-name").textContent = stitch.name;
  $("v-abbr").textContent = stitch.abbr;
  $("v-notes").textContent = stitch.notes;
  $("v-link").hidden = !stitch.link;
  if (stitch.link) $("v-link").href = stitch.link;
  $("viewer").showModal();
  if (!stitch.media_path) return;
  // Ask for a new address each time, because old ones stop working after an hour.
  let fresh = stitch;
  try { fresh = await store.refresh(stitch); } catch { /* the earlier address may still work */ }
  if (current === stitch && $("viewer").open && fresh.mediaUrl) $("v-media").replaceChildren(mediaElement(fresh, true));
}

// Emptying the viewer also stops a playing video.
$("viewer").onclose = () => { if (!$("viewer").open) $("v-media").replaceChildren(); };

function edit(stitch) {
  current = stitch;
  form.reset();
  $("e-error").textContent = "";
  $("e-title").textContent = stitch ? "Edit stitch" : "Add a stitch";
  $("keep-row").hidden = !stitch?.media_path;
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
  $("e-save").textContent = "Saving…";
  try {
    await store.save(current, {
      name: fields.name.value.trim(),
      abbr: fields.abbr.value.trim(),
      notes: fields.notes.value.trim(),
      link,
    }, file, fields.remove.checked);
    $("editor").close();
    $("search").value = "";
    await reload();
  } catch {
    fail("The stitch wasn’t saved. Check your internet connection and try again.");
  } finally {
    $("e-save").disabled = false;
    $("e-save").textContent = "Save stitch";
  }
};

$("search").oninput = render;
$("v-close").onclick = () => $("viewer").close();
$("v-edit").onclick = () => { $("viewer").close(); edit(current); };
$("e-cancel").onclick = () => $("editor").close();
$("v-delete").onclick = () => askDelete(current.name, "Delete stitch", async () => {
  await store.remove(current);
  $("viewer").close();
  await reload();
});

function askDelete(name, label, action) {
  $("c-text").textContent = `Delete “${name}”?`;
  $("c-yes").textContent = label;
  $("c-yes").onclick = async () => {
    try {
      await action();
      $("confirm").close();
    } catch {
      $("c-text").textContent = `“${name}” wasn’t deleted. Try again.`;
    }
  };
  $("confirm").showModal();
}
$("c-no").onclick = () => $("confirm").close();

$("login").onsubmit = async (event) => {
  event.preventDefault();
  const fields = $("login").elements;
  $("l-error").textContent = "";
  $("l-go").disabled = true;
  try {
    await store.signIn(fields.email.value.trim(), fields.password.value);
    $("login").reset();
  } catch (error) {
    $("l-error").textContent = error.code === "invalid_credentials"
      ? "That email and password don’t match. Check both and try again."
      : "Sign-in didn’t work. Check your internet connection. If it keeps failing, your Supabase project may be paused.";
  } finally {
    $("l-go").disabled = false;
  }
};
$("sign-out").onclick = () => store.signOut();

// Runs when the page opens, and each time someone signs in or out.
function userChanged(user) {
  $("welcome").hidden = Boolean(user);
  $("library").hidden = $("signed-in").hidden = !user;
  if ((user?.id ?? null) === userId) return;
  userId = user?.id ?? null;
  stitches = [];
  projects = [];
  openId = null;
  $("project-grid").replaceChildren();
  $("rows").replaceChildren();
  showSection("stitches");
  $("grid").replaceChildren();
  $("status").textContent = "";
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  // Supabase asks for its own calls to wait until this function has finished.
  if (user) { $("status").textContent = "Loading your stitches…"; setTimeout(reload); setTimeout(reloadProjects); }
}
// Waits until every script is loaded, projects.js included.
document.addEventListener("DOMContentLoaded", () => store.onUser(userChanged));
