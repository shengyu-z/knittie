// The projects section: a list of projects, and one project shown row by row.
const projectForm = $("project-form");
let projects = [];
let openId = null; // the project on screen, or null for the list
let editingProject = null;

function showSection(name) {
  const isProjects = name === "projects";
  $("stitch-section").hidden = isProjects;
  $("project-section").hidden = !isProjects;
  $("tab-stitches").setAttribute("aria-pressed", String(!isProjects));
  $("tab-projects").setAttribute("aria-pressed", String(isProjects));
  $("add").textContent = isProjects ? "Add a project" : "Add a stitch";
  $("add").onclick = isProjects ? () => editProject(null) : () => edit(null);
}

async function reloadProjects() {
  const askedBy = userId;
  try {
    const found = await store.listProjects();
    if (askedBy !== userId) return;
    projects = found;
    renderProjects();
  } catch {
    if (askedBy !== userId) return;
    $("project-status").textContent = "Your projects didn’t load. Check your internet connection, then reload the page.";
  }
}

const progressText = (project) =>
  project.done.length === project.rows.length ? "Finished" : `${project.done.length} of ${project.rows.length} rows done`;

function progressBar(project) {
  const bar = document.createElement("progress");
  bar.max = project.rows.length;
  bar.value = project.done.length;
  bar.setAttribute("aria-label", progressText(project));
  return bar;
}

function renderProjects() {
  const open = projects.find((project) => project.id === openId);
  $("project-list").hidden = Boolean(open);
  $("project-page").hidden = !open;
  if (open) return renderRows(open);
  openId = null;
  $("project-status").textContent = projects.length ? "" : "No projects yet. Add one to follow it row by row.";
  $("project-grid").replaceChildren(...projects.map((project) => {
    const name = document.createElement("strong");
    name.textContent = project.name;
    const text = document.createElement("span");
    text.className = "abbr";
    text.textContent = progressText(project);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card project";
    card.append(name, text, progressBar(project));
    card.onclick = () => {
      openId = project.id;
      renderProjects();
      $("rows").querySelector(".next")?.scrollIntoView({ block: "center" });
    };
    const item = document.createElement("li");
    item.append(card);
    return item;
  }));
}

// Finds the library stitch for a word of a row: "k2tog" as written, then "k" for "k2".
function findStitch(word) {
  const match = (text) => stitches.find((s) => s.abbr && s.abbr.toLowerCase() === text);
  const lower = word.toLowerCase();
  return match(lower) ?? match(lower.replace(/\d+$/, ""));
}

// Splits a row into words, and turns the ones in the stitch library into buttons.
function rowText(text) {
  const line = document.createElement("span");
  line.className = "row-text";
  for (const part of text.split(/([\p{L}\p{N}]+)/u)) {
    const stitch = part && findStitch(part);
    if (!stitch) { line.append(part); continue; }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stitch-word";
    button.textContent = part;
    button.title = stitch.name;
    button.onclick = () => view(stitch);
    line.append(button);
  }
  return line;
}

function renderRows(project) {
  $("p-name").textContent = project.name;
  $("p-notes").textContent = project.notes;
  $("p-progress").replaceChildren(progressText(project), progressBar(project));
  const done = new Set(project.done);
  const next = project.rows.findIndex((_, index) => !done.has(index + 1)) + 1;
  $("rows").replaceChildren(...project.rows.map((text, index) => {
    const number = index + 1;
    const isDone = done.has(number);
    const item = document.createElement("li");
    item.className = isDone ? "done" : number === next ? "next" : "";
    const label = document.createElement("span");
    label.className = "row-number";
    label.textContent = number;
    const row = splitRow(text);
    const words = rowText(row.text);
    if (row.label && row.label !== "Step") {
      const small = document.createElement("small");
      small.textContent = row.label;
      words.prepend(small);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = number === next ? "mark primary" : "mark";
    button.dataset.row = number;
    button.setAttribute("aria-pressed", String(isDone));
    button.setAttribute("aria-label", `Row ${number} done`);
    button.textContent = isDone ? "✓ Done" : "Mark done";
    button.onclick = () => markRow(project, number, !isDone);
    item.append(label, words, button);
    return item;
  }));
}

async function markRow(project, number, isDone) {
  const before = project.done;
  const redraw = () => { if (openId === project.id) renderProjects(); };
  project.done = isDone ? [...before, number] : before.filter((n) => n !== number);
  $("p-error").textContent = "";
  redraw();
  $("rows").querySelector(`[data-row="${number}"]`)?.focus({ preventScroll: true });
  try {
    await store.setRowDone(project.id, number, isDone);
  } catch {
    project.done = isDone ? project.done.filter((n) => n !== number) : [...project.done, number];
    redraw();
    $("p-error").textContent = `Row ${number} wasn’t saved. Check your internet connection and try again.`;
  }
}

function editProject(project) {
  editingProject = project;
  projectForm.reset();
  $("pe-error").textContent = "";
  $("pe-title").textContent = project ? "Edit project" : "Add a project";
  $("pattern-help").hidden = Boolean(project);
  $("prompt-text").hidden = true;
  $("rows-hint").textContent = project ? "one row per line" : "one row per line, or text converted by an AI";
  filled = { name: "", notes: "" };
  projectForm.elements.name.value = project?.name ?? "";
  projectForm.elements.notes.value = project?.notes ?? "";
  projectForm.elements.rows.value = project?.rows.join("\n") ?? "";
  previewPattern();
  $("project-editor").showModal();
}

// A saved project already has all its rows written out, so editing keeps them line by line.
function readRows() {
  const text = projectForm.elements.rows.value;
  if (!editingProject) return readPattern(text);
  return { labelled: false, problems: [], rows: text.split("\n").map((line) => line.trim()).filter(Boolean) };
}

// Shows the rows the app understood, before anything is saved.
let filled = { name: "", notes: "" }; // what the pattern text filled in by itself
function previewPattern() {
  const pattern = readRows();
  $("repeat-field").hidden = Boolean(editingProject) || pattern.labelled;
  $("preview").replaceChildren();
  if (!pattern.labelled) return;
  for (const key of ["name", "notes"]) {
    const field = projectForm.elements[key];
    const value = key === "name" ? pattern.name.slice(0, 80) : pattern.notes;
    if (field.value === filled[key]) { field.value = value; filled[key] = value; }
  }
  const list = (items, className) => {
    const element = document.createElement("ul");
    element.className = className;
    element.append(...items.map((item) => {
      const line = document.createElement("li");
      line.textContent = item;
      return line;
    }));
    return element;
  };
  const title = document.createElement("strong");
  if (pattern.problems.length) {
    title.textContent = "Fix these lines before saving:";
    $("preview").append(title, list(pattern.problems, "error"));
  } else {
    title.textContent = `${pattern.rows.length} rows and steps to mark done`;
    $("preview").append(title, list(pattern.rows, "found"));
  }
}
projectForm.elements.rows.oninput = previewPattern;

$("copy-prompt").onclick = async () => {
  try {
    await navigator.clipboard.writeText(AI_PROMPT);
    $("copy-status").textContent = "Copied. Paste it into the AI, then add your pattern at the end.";
  } catch {
    $("copy-status").textContent = "Your browser blocked copying. Select the text below and copy it.";
    $("prompt-text").value = AI_PROMPT;
    $("prompt-text").hidden = false;
    $("prompt-text").select();
  }
};

projectForm.onsubmit = async (event) => {
  event.preventDefault();
  const fields = projectForm.elements;
  const fail = (message) => { $("pe-error").textContent = message; };
  const pattern = readRows();
  const lines = pattern.rows;
  const repeat = editingProject || pattern.labelled ? 1 : Number(fields.repeat.value);
  if (pattern.problems.length) return fail("Some lines of the pattern need fixing first.");
  if (!fields.name.value.trim()) return fail("Give the project a name.");
  if (!lines.length) return fail("Write at least one row.");
  if (lines.length * repeat > ROW_LIMIT) return fail(`A project can have up to ${ROW_LIMIT} rows.`);
  const rows = Array.from({ length: repeat }, () => lines).flat();
  $("pe-save").disabled = true;
  try {
    const saved = await store.saveProject(editingProject, {
      name: fields.name.value.trim(),
      notes: fields.notes.value.trim(),
      rows,
      done: (editingProject?.done ?? []).filter((number) => number <= rows.length),
    });
    openId = saved.id;
    $("project-editor").close();
    await reloadProjects();
  } catch {
    fail("The project wasn’t saved. Check your internet connection and try again.");
  } finally {
    $("pe-save").disabled = false;
  }
};

$("tab-stitches").onclick = () => showSection("stitches");
$("tab-projects").onclick = () => showSection("projects");
$("pe-cancel").onclick = () => $("project-editor").close();
$("p-back").onclick = () => { openId = null; renderProjects(); };
$("p-edit").onclick = () => editProject(projects.find((project) => project.id === openId));
$("p-delete").onclick = () => {
  const project = projects.find((item) => item.id === openId);
  askDelete(project.name, "Delete project", async () => {
    await store.removeProject(project);
    openId = null;
    await reloadProjects();
  });
};
