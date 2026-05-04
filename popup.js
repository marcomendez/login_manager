const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

let users = [];
let activeUserId = null;
let editingUserId = null;

function sendMessage(type, data = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, ...data }, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { success: false, error: "No response" });
    });
  });
}

function   showLoading(text = "Processing...") {
  $("#loading-text").textContent = text;
  $("#loading-overlay").classList.remove("hidden");
}

function hideLoading() {
  $("#loading-overlay").classList.add("hidden");
}

function showView(viewId) {
  $$(".view").forEach(v => v.classList.add("hidden"));
  $(`#${viewId}`).classList.remove("hidden");
}

async function loadUsers() {
  const result = await sendMessage("GET_USERS");
  if (result.success) {
    users = result.users;
  }
  return users;
}

async function loadActiveUser() {
  const result = await sendMessage("GET_ACTIVE_USER");
  if (result.success && result.user) {
    activeUserId = result.user.id;
  } else {
    activeUserId = null;
  }
}

function renderUserList() {
  const list = $("#user-list");
  const empty = $("#empty-state");

  list.innerHTML = "";

  if (users.length === 0) {
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");

  users.forEach(user => {
    const isActive = user.id === activeUserId;
    const hasToken = !!user.token;
    const lastUsed = user.lastUsed ? new Date(user.lastUsed).toLocaleDateString() : "";
    const tokenTime = user.tokenAcquired ? new Date(user.tokenAcquired).toLocaleTimeString() : "";

    const item = document.createElement("div");
    item.className = `user-item${isActive ? " active" : ""}`;
    item.innerHTML = `
      <div class="user-info">
        <span class="user-name">${escapeHtml(user.name)}</span>
        <span class="user-username">${escapeHtml(user.username)}</span>
        ${hasToken && tokenTime ? `<span class="user-username" style="font-size:10px;">Token: ${tokenTime}</span>` : ""}
      </div>
      <div class="user-actions" style="flex-wrap:wrap;justify-content:flex-end;">
         ${!hasToken
          ? `<button class="btn btn-outline btn-sm btn-login" data-id="${user.id}" style="font-size:10px;padding:3px 8px;">Login</button>`
          : `<button class="btn btn-text btn-sm btn-refresh-token" data-id="${user.id}" title="Refresh token" style="font-size:10px;">↻</button>`
        }
        <button class="btn btn-primary btn-sm btn-switch" data-id="${user.id}" ${!hasToken ? "disabled title='Login first'" : ""}>
          Switch
        </button>
        <button class="btn btn-text btn-sm btn-edit" data-id="${user.id}">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M8.5 1.5l2 2L4 10H2V8L8.5 1.5Z" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="btn btn-text btn-sm btn-delete" data-id="${user.id}">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 3h8M4.5 3V2h3v1M5 5v4M7 5v4M3 3l.5 7h5l.5-7" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
    `;
    list.appendChild(item);
  });

  updateActiveUserDisplay();
}

function updateActiveUserDisplay() {
  const activeEl = $("#active-user");
  const activeName = $("#active-user-name");

  const activeUser = users.find(u => u.id === activeUserId);

  if (activeUser) {
    activeName.textContent = activeUser.name;
    activeEl.classList.remove("hidden");
  } else {
    activeEl.classList.add("hidden");
  }
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// --- Event Handlers ---

$("#btn-add").addEventListener("click", () => {
  editingUserId = null;
    $("#form-title").textContent = "Add User";
  $("#user-form").reset();
  $("#form-id").value = "";
  $("#form-portal").value = "https://staging.providencesolutions.io";
  showView("view-form");
});

$("#btn-back").addEventListener("click", () => {
  editingUserId = null;
  showView("view-list");
});

$("#user-list").addEventListener("click", async (e) => {
  const switchBtn = e.target.closest(".btn-switch");
  const editBtn = e.target.closest(".btn-edit");
  const deleteBtn = e.target.closest(".btn-delete");
  const loginBtn = e.target.closest(".btn-login");
  const refreshBtn = e.target.closest(".btn-refresh-token");

  if (loginBtn || refreshBtn) {
    const userId = (loginBtn || refreshBtn).dataset.id;
    const user = users.find(u => u.id === userId);
    showLoading(`Opening portal for ${user.name} login...`);
    const result = await sendMessage("LOGIN_USER", { id: userId });
    hideLoading();
    if (!result.success) {
      alert("Login error:\n" + result.error);
    } else {
      activeUserId = userId;
      await loadUsers();
      renderUserList();
    }
  }

  if (switchBtn) {
    const userId = switchBtn.dataset.id;
    const user = users.find(u => u.id === userId);
    console.log("[Popup] All users:", users.map(u => ({ id: u.id, name: u.name, tokenLen: u.token?.length || 0 })));
    console.log("[Popup] Clicked Switch - userId:", userId, "matched user:", user?.name, "token:", user?.token?.substring(0, 20));
    showLoading(`Switching to ${user.name}...`);
    const result = await sendMessage("SWITCH_USER", { id: userId });
    hideLoading();
    if (!result.success) {
      alert("Error: " + result.error);
    } else {
      window.close();
    }
  }

  if (editBtn) {
    const userId = editBtn.dataset.id;
    const user = users.find(u => u.id === userId);
    if (!user) return;

    editingUserId = userId;
    $("#form-title").textContent = "Edit User";
    $("#form-id").value = user.id;
    $("#form-name").value = user.name;
    $("#form-username").value = user.username;
    $("#form-password").value = user.password;
    $("#form-portal").value = user.portal || "https://staging.providencesolutions.io";
    showView("view-form");
  }

  if (deleteBtn) {
    const userId = deleteBtn.dataset.id;
    const user = users.find(u => u.id === userId);
    if (!user) return;

    if (confirm(`Delete user "${user.name}"?`)) {
      await sendMessage("DELETE_USER", { id: userId });
      await loadUsers();
      if (activeUserId === userId) activeUserId = null;
      renderUserList();
    }
  }
});

$("#user-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const name = $("#form-name").value.trim();
  const username = $("#form-username").value.trim();
  const password = $("#form-password").value.trim();
  const portal = $("#form-portal").value.trim();

  if (!name || !username || !password) return;

  showLoading(editingUserId ? "Saving changes..." : "Adding user and logging in...");

  try {
    let userId = editingUserId;

    if (editingUserId) {
      await sendMessage("UPDATE_USER", {
        id: editingUserId,
        data: { name, username, password, portal }
      });
    } else {
      const result = await sendMessage("ADD_USER", {
        data: { name, username, password, portal }
      });
      if (result.success) {
        userId = result.user.id;
      }
    }

    if (userId && !editingUserId) {
      const refreshedUsers = await loadUsers();
      alert("User saved successfully. To log in, click the Login button in the list.");
    }

    editingUserId = null;
    await loadUsers();
    renderUserList();
    showView("view-list");
  } finally {
    hideLoading();
  }
});

// --- Init ---

(async () => {
  await loadUsers();
  await loadActiveUser();
  renderUserList();
})();
