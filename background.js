const API_BASE = "https://providence-tenant-spons-staging-esgccthg3d7fgdw.centralus-01.azurewebsites.net";
const PORTAL_URL = "https://staging.providencesolutions.io";
const STORAGE_KEY_USERS = "impersonation_users";
const STORAGE_KEY_ACTIVE = "impersonation_active_user";

async function getUsers() {
  const result = await chrome.storage.local.get(STORAGE_KEY_USERS);
  return result[STORAGE_KEY_USERS] || [];
}

async function saveUsers(users) {
  await chrome.storage.local.set({ [STORAGE_KEY_USERS]: users });
}

async function addUser(user) {
  const users = await getUsers();
  user.id = Date.now().toString();
  user.createdAt = new Date().toISOString();
  users.push(user);
  await saveUsers(users);
  return user;
}

async function updateUser(id, updates) {
  const users = await getUsers();
  const idx = users.findIndex(u => u.id === id);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...updates };
  await saveUsers(users);
  return users[idx];
}

async function deleteUser(id) {
  const users = await getUsers();
  await saveUsers(users.filter(u => u.id !== id));
}

async function setActiveUser(userId) {
  await chrome.storage.local.set({ [STORAGE_KEY_ACTIVE]: { userId, timestamp: Date.now() } });
}

async function getActiveUser() {
  const result = await chrome.storage.local.get(STORAGE_KEY_ACTIVE);
  if (!result[STORAGE_KEY_ACTIVE]) return null;
  const users = await getUsers();
  return users.find(u => u.id === result[STORAGE_KEY_ACTIVE].userId) || null;
}

async function clearActiveUser() {
  await chrome.storage.local.remove(STORAGE_KEY_ACTIVE);
}

async function loginViaPortal(user) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  await chrome.tabs.update(tab.id, { url: `${PORTAL_URL}/#/login` });

  await new Promise((resolve) => {
    const listener = (tabId, info) => {
      if (tabId === tab.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });

  await new Promise(r => setTimeout(r, 1500));

  const urlCheck = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({
      url: window.location.href,
      hash: window.location.hash,
      hasToken: !!localStorage.getItem("token"),
      hasLogin: !!document.querySelector('input[formcontrolname="user"], input[type="password"]'),
    })
  });

  const check = urlCheck[0]?.result;
  console.log("[Login] Check:", check);

  if (check && !check.hasLogin && check.hasToken) {
    console.log("[Login] Already authenticated, clearing token");
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        localStorage.removeItem("token");
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("connectionId");
      }
    });
    await chrome.tabs.reload(tab.id);
    await new Promise((resolve) => {
      const listener = (tabId, info) => {
        if (tabId === tab.id && info.status === "complete") {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
    });
    await new Promise(r => setTimeout(r, 1500));
  }

  const formReady = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      return new Promise((resolve) => {
        let attempts = 0;
        const interval = setInterval(() => {
          attempts++;
          const userField = document.querySelector('input[formcontrolname="user"]') ||
                            document.querySelector('input[autocomplete="username"]');
          const passField = document.querySelector('input[formcontrolname="password"]') ||
                            document.querySelector('input[type="password"]');

          if (userField && passField) {
            clearInterval(interval);
            resolve({ ready: true });
            return;
          }

          if (attempts >= 60) {
            clearInterval(interval);
            const inputs = Array.from(document.querySelectorAll("input")).map(i => ({
              tag: i.tagName,
              visible: i.getBoundingClientRect().width > 0,
              fc: i.getAttribute("formcontrolname"),
              ac: i.getAttribute("autocomplete"),
              type: i.getAttribute("type"),
              ph: i.getAttribute("placeholder"),
            }));
            resolve({
              ready: false,
              attempts,
              inputCount: inputs.length,
              hasAppRoot: !!document.querySelector("app-auth-login"),
              inputs,
              url: window.location.href,
            });
          }
        }, 500);
      });
    }
  });

  const status = formReady[0]?.result;
  if (!status?.ready) {
    throw new Error(`Login form not found after ${status?.attempts * 0.5}s. Inputs: ${status?.inputCount}. App root: ${status?.hasAppRoot}. URL: ${status?.url}. Details: ${JSON.stringify(status?.inputs)}`);
  }

  const submitResult = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (credentials) => {
      try {
        const userField = document.querySelector('input[formcontrolname="user"]') ||
                          document.querySelector('input[autocomplete="username"]');
        const passField = document.querySelector('input[formcontrolname="password"]') ||
                          document.querySelector('input[type="password"]');

        if (!userField || !passField) {
          return { success: false, error: "Fields not found" };
        }

        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        nativeSetter.call(userField, credentials.username);
        userField.dispatchEvent(new Event("input", { bubbles: true }));
        userField.dispatchEvent(new Event("change", { bubbles: true }));
        userField.dispatchEvent(new Event("blur", { bubbles: true }));

        nativeSetter.call(passField, credentials.password);
        passField.dispatchEvent(new Event("input", { bubbles: true }));
        passField.dispatchEvent(new Event("change", { bubbles: true }));
        passField.dispatchEvent(new Event("blur", { bubbles: true }));

        const signInBtn = document.querySelector("button[type='submit']");
        if (signInBtn) {
          signInBtn.click();
          return { success: true, method: "submit_btn" };
        }

        const buttons = document.querySelectorAll("button");
        for (const btn of buttons) {
          if (btn.textContent?.trim() === "Sign In") {
            btn.click();
            return { success: true, method: "text_btn" };
          }
        }

        const form = document.querySelector("form");
        if (form) {
          form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
          return { success: true, method: "form_dispatch" };
        }

        return { success: false, error: "No submit element found" };
      } catch (e) {
        return { success: false, error: e.message };
      }
    },
    args: [{ username: user.username, password: user.password }]
  });

  if (!submitResult[0]?.result?.success) {
    throw new Error("Submit failed: " + submitResult[0]?.result?.error);
  }

  await new Promise(r => setTimeout(r, 4000));

  const tokenResult = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      return new Promise((resolve) => {
        let attempts = 0;
        const interval = setInterval(() => {
          attempts++;
          const token = localStorage.getItem("token");
          if (token) {
            clearInterval(interval);
            resolve({ success: true, token });
          }
          if (attempts >= 20) {
            clearInterval(interval);
            resolve({ success: false, error: "No token after 10s. URL: " + window.location.href });
          }
        }, 500);
      });
    }
  });

  const tokenData = tokenResult[0]?.result;
  if (!tokenData?.success) {
    const tabInfo = await chrome.tabs.get(tab.id);
    throw new Error(`${tokenData?.error} | Tab URL: ${tabInfo?.url}`);
  }

  const users = await getUsers();
  const idx = users.findIndex(u => u.id === user.id);
  if (idx !== -1) {
    users[idx].token = tokenData.token;
    users[idx].tokenAcquired = new Date().toISOString();
    users[idx].lastUsed = new Date().toISOString();
    await saveUsers(users);
  }

  return tokenData.token;
}

async function updateAuthRule(user) {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1]
  });

  if (!user?.token) return;

  await chrome.declarativeNetRequest.updateDynamicRules({
    addRules: [{
      id: 1,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{
          header: "Authorization",
          operation: "set",
          value: `Bearer ${user.token}`
        }]
      },
      condition: {
        urlFilter: "providence-tenant-spons-staging",
        resourceTypes: ["xmlhttprequest"]
      }
    }]
  });
}

async function openPortalWithToken(user) {
  const token = user.token;
  if (!token) throw new Error("No token. Login first.");

  console.log("[Switch] Navigating for:", user.name, "Token:", token.substring(0, 30) + "...");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.tabs.update(tab.id, { url: PORTAL_URL });

  await new Promise((resolve) => {
    const listener = (tabId, info) => {
      if (tabId === tab.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (tok) => {
      localStorage.setItem("token", tok);
    },
    args: [token]
  });

  await new Promise(resolve => setTimeout(resolve, 500));

  console.log("[Switch] Token injected, reloading for:", user.name);
  await chrome.tabs.reload(tab.id);
  return tab.id;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case "GET_USERS":
          sendResponse({ success: true, users: await getUsers() });
          break;
        case "ADD_USER":
          sendResponse({ success: true, user: await addUser(message.data) });
          break;
        case "UPDATE_USER":
          sendResponse({ success: true, user: await updateUser(message.id, message.data) });
          break;
        case "DELETE_USER":
          await deleteUser(message.id);
          sendResponse({ success: true });
          break;
        case "LOGIN_USER": {
          const users = await getUsers();
          const user = users.find(u => u.id === message.id);
          if (!user) { sendResponse({ success: false, error: "User not found" }); return; }
          const token = await loginViaPortal(user);
          await setActiveUser(user.id);
          await updateAuthRule({ ...user, token });
          sendResponse({ success: true, token });
          break;
        }
        case "SWITCH_USER": {
          const users = await getUsers();
          const user = users.find(u => u.id === message.id);
          if (!user) { sendResponse({ success: false, error: "User not found" }); return; }
          if (!user.token) { sendResponse({ success: false, error: "No token. Login first." }); return; }
          await setActiveUser(user.id);
          await updateAuthRule(user);
          await openPortalWithToken(user);
          sendResponse({ success: true });
          break;
        }
        case "LOGOUT_USER":
          await clearActiveUser();
          await updateAuthRule(null);
          sendResponse({ success: true });
          break;
        case "GET_ACTIVE_USER":
          sendResponse({ success: true, user: await getActiveUser() });
          break;
        default:
          sendResponse({ success: false, error: "Unknown message" });
      }
    } catch (error) {
      console.error("[Impersonation]", error);
      sendResponse({ success: false, error: error.message });
    }
  })();
  return true;
});

chrome.runtime.onStartup.addListener(async () => {
  await updateAuthRule(await getActiveUser());
});

chrome.runtime.onInstalled.addListener(async () => {
  await updateAuthRule(null);
});
