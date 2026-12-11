(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const board = $("workspace");
  const inventory = $("inventory");
  const items = new Map();
  let csrf = "";
  let admin = false;
  let selected = null;
  let merging = false;
  let drag = null;
  let saveTimer;
  let localKey = "";
  let token = "";

  function status(text, error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
  }

  function playerToken() {
    try { token = localStorage.getItem("gggs-craft-player") || ""; } catch (error) {}
    if (!/^[a-f0-9]{64}$/.test(token)) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      token = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      try { localStorage.setItem("gggs-craft-player", token); } catch (error) {
        status("Browser storage is unavailable. Guest progress may not be recoverable after leaving.", true);
      }
    }
  }

  async function api(action, fields = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 40000);
    try {
      const response = await fetch("/backend/craft-api.php", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-Craft-Token": token,
          "X-Craft-CSRF": csrf
        },
        body: JSON.stringify({ ...fields, action }), signal: controller.signal
      });
      let result;
      try { result = await response.json(); } catch (error) {
        throw new Error("The server did not return JSON. Upload the backend to PHP hosting.");
      }
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
      return result;
    } catch (error) {
      if (error.name === "AbortError") throw new Error("Generation timed out. Your existing collection is unchanged.");
      throw error;
    } finally { clearTimeout(timer); }
  }

  function makeChip(item, onBoard = false) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "element" + (onBoard ? " board-element" : "") + (item.first ? " first" : "");
    chip.dataset.id = item.id;
    const emoji = document.createElement("span");
    emoji.className = "element-emoji";
    emoji.textContent = item.emoji;
    const name = document.createElement("span");
    name.textContent = item.name;
    chip.append(emoji, name);
    chip.title = item.first ? `${item.name} — First Discovery on this GGGS instance` : item.name;
    if (!onBoard) chip.setAttribute("aria-label", `Add ${item.name} to workspace`);
    return chip;
  }

  function renderInventory() {
    const query = $("search").value.trim().toLowerCase();
    let list = Array.from(items.values()).filter(item => item.name.toLowerCase().includes(query) && (!$("first-only").checked || item.first));
    if ($("sort").value === "name") list.sort((a, b) => a.name.localeCompare(b.name));
    else list.reverse();
    inventory.replaceChildren(...list.map(item => makeChip(item)));
    $("element-count").textContent = items.size;
  }

  function updateHint() { $("board-hint").hidden = Boolean(board.querySelector(".board-element")); }

  function saveBoard() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const saved = Array.from(board.querySelectorAll(".board-element")).map(chip => ({ id: chip.dataset.id, x: parseFloat(chip.style.left), y: parseFloat(chip.style.top) }));
      try { localStorage.setItem(localKey, JSON.stringify(saved)); } catch (error) {}
    }, 150);
  }

  function position(chip, x, y) {
    const maxX = Math.max(4, board.clientWidth - chip.offsetWidth - 4);
    const maxY = Math.max(4, board.clientHeight - chip.offsetHeight - 4);
    chip.style.left = Math.max(4, Math.min(maxX, Number.isFinite(x) ? x : 30)) + "px";
    chip.style.top = Math.max(4, Math.min(maxY, Number.isFinite(y) ? y : 30)) + "px";
  }

  function spawn(id, x, y) {
    if (!items.has(id)) return null;
    if (board.querySelectorAll(".board-element").length >= 200) {
      status("Workspace limit reached. Clear the workspace to make room; your collection stays saved.", true);
      return null;
    }
    const chip = makeChip(items.get(id), true);
    board.append(chip);
    position(chip, x, y);
    updateHint();
    saveBoard();
    return chip;
  }

  function learn(element) {
    items.set(element.id, element);
    renderInventory();
  }

  function deselect() {
    if (selected) selected.classList.remove("selected");
    selected = null;
  }

  async function combine(a, b) {
    if (merging || !a || !b || a === b || !a.isConnected || !b.isConnected) return;
    merging = true;
    deselect();
    a.classList.add("merging");
    b.classList.add("merging");
    const first = items.get(a.dataset.id);
    const second = items.get(b.dataset.id);
    status(`Combining ${first.name} + ${second.name}...`);
    try {
      const result = await api("merge", { a: first.id, b: second.id });
      const x = (parseFloat(a.style.left) + parseFloat(b.style.left)) / 2;
      const y = (parseFloat(a.style.top) + parseFloat(b.style.top)) / 2;
      a.remove(); b.remove();
      learn(result.element);
      spawn(result.element.id, x, y);
      status(`${first.name} + ${second.name} = ${result.element.name}${result.new ? " · Added to your collection" : ""}${result.new && result.element.first ? " · First Discovery here!" : ""}`);
    } catch (error) {
      status(error.message, true);
    } finally {
      a.classList.remove("merging"); b.classList.remove("merging");
      merging = false;
      saveBoard(); updateHint();
    }
  }

  function overlapTarget(chip) {
    const r = chip.getBoundingClientRect();
    let target = null;
    let distance = Infinity;
    for (const other of board.querySelectorAll(".board-element")) {
      if (other === chip) continue;
      const q = other.getBoundingClientRect();
      if (r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) {
        const d = Math.hypot((r.left + r.right - q.left - q.right) / 2, (r.top + r.bottom - q.top - q.bottom) / 2);
        if (d < distance) { distance = d; target = other; }
      }
    }
    return target;
  }

  function startDrag(event) {
    const chip = event.target.closest(".element");
    if (!chip || merging || drag || event.button !== 0) return;
    event.preventDefault();
    const rect = chip.getBoundingClientRect();
    const ghost = chip.cloneNode(true);
    ghost.classList.remove("board-element", "selected");
    ghost.classList.add("drag-ghost");
    ghost.style.left = rect.left + "px";
    ghost.style.top = rect.top + "px";
    document.body.append(ghost);
    drag = { chip, ghost, id: chip.dataset.id, onBoard: chip.classList.contains("board-element"), pointer: event.pointerId, x: event.clientX, y: event.clientY, dx: event.clientX - rect.left, dy: event.clientY - rect.top, moved: false };
    if (drag.onBoard) chip.style.opacity = ".25";
    document.body.setPointerCapture(event.pointerId);
  }

  document.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
    drag.ghost.style.left = event.clientX - drag.dx + "px";
    drag.ghost.style.top = event.clientY - drag.dy + "px";
  });

  document.addEventListener("pointerup", event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    d.ghost.remove();
    d.chip.style.opacity = "";
    if (document.body.hasPointerCapture(event.pointerId)) document.body.releasePointerCapture(event.pointerId);
    const bounds = board.getBoundingClientRect();
    const inside = event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (d.onBoard && !d.moved) {
      if (selected && selected !== d.chip) combine(selected, d.chip);
      else { deselect(); selected = d.chip; selected.classList.add("selected"); }
      return;
    }
    let chip = d.chip;
    if (!d.onBoard) {
      if (!inside && d.moved) return;
      const count = board.querySelectorAll(".board-element").length;
      chip = spawn(d.id, inside ? event.clientX - bounds.left - d.dx : 25 + (count % 3) * 28, inside ? event.clientY - bounds.top - d.dy : 30 + (count % 6) * 48);
      if (!chip) return;
    } else if (inside) {
      position(chip, event.clientX - bounds.left - d.dx, event.clientY - bounds.top - d.dy);
    } else {
      chip.remove(); deselect(); updateHint(); saveBoard(); return;
    }
    if (inside) {
      const target = overlapTarget(chip);
      if (target) combine(chip, target);
    }
    saveBoard();
  });

  document.addEventListener("pointercancel", () => {
    if (!drag) return;
    drag.chip.style.opacity = "";
    drag.ghost.remove();
    drag = null;
  });
  board.addEventListener("pointerdown", startDrag);
  inventory.addEventListener("pointerdown", startDrag);
  inventory.addEventListener("click", event => {
    if (event.detail !== 0) return;
    const chip = event.target.closest(".element");
    if (chip) spawn(chip.dataset.id, 30, 30);
  });
  board.addEventListener("click", event => {
    if (event.detail !== 0) return;
    const chip = event.target.closest(".element");
    if (!chip) return;
    if (selected && selected !== chip) combine(selected, chip);
    else { deselect(); selected = chip; selected.classList.add("selected"); }
  });
  board.addEventListener("keydown", event => {
    if (event.key === "Escape") deselect();
    if ((event.key === "Delete" || event.key === "Backspace") && selected && !merging) {
      event.preventDefault(); selected.remove(); deselect(); saveBoard(); updateHint();
    }
  });
  $("clear-board").addEventListener("click", () => {
    if (merging) return;
    for (const chip of board.querySelectorAll(".board-element")) chip.remove();
    deselect(); saveBoard(); updateHint();
    status("Workspace cleared. Your discovered elements are still saved.");
  });
  for (const id of ["search", "sort", "first-only"]) $(id).addEventListener(id === "search" ? "input" : "change", renderInventory);
  window.addEventListener("resize", () => {
    for (const chip of board.querySelectorAll(".board-element")) position(chip, parseFloat(chip.style.left), parseFloat(chip.style.top));
  });

  let adminBusy = false;
  function showAdmin() {
    $("admin-login").hidden = admin;
    $("admin-controls").hidden = !admin;
  }
  async function adminTask(action, fields, callback) {
    if (adminBusy) return;
    adminBusy = true;
    $("admin-status").textContent = "Please wait...";
    for (const button of $("admin-dialog").querySelectorAll("button")) button.disabled = true;
    try {
      const result = await api(action, fields);
      callback(result);
    } catch (error) { $("admin-status").textContent = error.message; }
    finally {
      adminBusy = false;
      for (const button of $("admin-dialog").querySelectorAll("button")) button.disabled = false;
    }
  }
  $("open-admin").addEventListener("click", () => {
    showAdmin();
    $("admin-status").textContent = "";
    $("admin-dialog").showModal();
  });
  $("close-admin").addEventListener("click", () => $("admin-dialog").close());
  $("admin-dialog").addEventListener("close", () => { $("admin-password").value = ""; });
  $("admin-login").addEventListener("submit", event => {
    event.preventDefault();
    const password = $("admin-password").value;
    $("admin-password").value = "";
    adminTask("admin-login", { password }, () => {
      admin = true; showAdmin();
      $("admin-status").textContent = "Admin access enabled for 30 minutes.";
    });
  });
  $("create-element").addEventListener("submit", event => {
    event.preventDefault();
    adminTask("admin-create", { name: $("new-name").value.trim(), emoji: $("new-emoji").value.trim() || "✨" }, result => {
      learn(result.element);
      $("admin-status").textContent = `${result.element.name} created or found, and added to your collection.`;
      $("new-name").value = "";
    });
  });
  $("admin-find").addEventListener("submit", event => {
    event.preventDefault();
    adminTask("admin-search", { query: $("admin-query").value.trim() }, result => {
      $("admin-results").replaceChildren();
      for (const element of result.items) {
        const button = makeChip(element);
        button.title = `Give ${element.name} to me`;
        button.addEventListener("click", () => adminTask("admin-grant", { id: element.id }, response => {
          learn(response.element);
          $("admin-status").textContent = `${response.element.name} added to your collection.`;
        }));
        $("admin-results").append(button);
      }
      $("admin-status").textContent = `${result.items.length} matches shown (up to 100). Select one to give it to yourself.`;
    });
  });
  $("admin-logout").addEventListener("click", () => adminTask("admin-logout", {}, () => {
    admin = false; showAdmin();
    $("admin-results").replaceChildren();
    $("admin-status").textContent = "Admin access ended.";
  }));

  async function start() {
    try {
      playerToken();
      const result = await api("init");
      csrf = result.csrf;
      admin = result.admin;
      for (const item of result.items) items.set(item.id, item);
      renderInventory();
      localKey = "gggs-craft-workspace-" + (result.account ? "account" : token);
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem(localKey) || "[]"); } catch (error) {}
      if (Array.isArray(saved)) {
        for (const entry of saved.slice(0, 200)) {
          if (entry && typeof entry.id === "string") spawn(entry.id, entry.x, entry.y);
        }
      }
      $("save-note").textContent = result.account
        ? "Collection saved on the server under your GGGS account. Workspace positions stay in this browser."
        : "Collection saved on the server. Keep this browser's site data to retain your guest identity. Signing in uses a separate account collection.";
      status("Start with Water, Fire, Wind and Earth. Merge any two elements.");
    } catch (error) { status(error.message, true); }
  }
  start();
})();
