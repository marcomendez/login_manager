(function () {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "INJECT_TOKEN" && message.token) {
      console.log("[Content] Token injected via message:", message.token.substring(0, 20));
      localStorage.setItem("token", message.token);
      sendResponse({ success: true });
    }
  });

  // On every page load, inject the active user's token
  chrome.runtime.sendMessage({ type: "GET_ACTIVE_USER" }, (response) => {
    if (response && response.success && response.user && response.user.token) {
      console.log("[Content] Injecting token for:", response.user.name, "Token:", response.user.token.substring(0, 20));
      localStorage.setItem("token", response.user.token);
    } else {
      console.log("[Content] No active user token available");
    }
  });
})();
