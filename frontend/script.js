document.addEventListener("DOMContentLoaded", () => {
  // --- CONFIGURATION ---
  const API_BASE_URL = "http://localhost:8000";
  const WS_URL = "ws://localhost:8000/ws?type=viewer";

  // --- DOM ELEMENTS ---
  const userListEl = document.getElementById("user-list");
  const logContentEl = document.getElementById("log-content");
  const selectedUserInfoEl = document.getElementById("selected-user-info");
  const wsStatusIndicator = document.getElementById("ws-status-indicator");
  const wsStatusText = document.getElementById("ws-status-text");
  const cursorContainer = document.getElementById("cursor-container");
  const renameModal = document.getElementById("rename-modal");
  const renameInput = document.getElementById("rename-input");
  const cancelRenameBtn = document.getElementById("cancel-rename-btn");
  const confirmRenameBtn = document.getElementById("confirm-rename-btn");
  const renameModalText = document.getElementById("rename-modal-text");

  // --- STATE ---
  let selectedUserId = null;
  let activeUsers = new Set();
  let websocket = null;
  let userToRename = null;

  // --- FUNCTIONS ---

  /**
   * Fetches the list of all unique users and their names from the API.
   */
  async function fetchUsers() {
    try {
      const response = await fetch(`${API_BASE_URL}/users`);
      if (!response.ok) {
        if (response.status === 404) {
          userListEl.innerHTML = `<li class="text-gray-500 p-2">No users found. Start a sender.</li>`;
          return;
        }
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const users = await response.json();
      renderUsers(users);
    } catch (error) {
      console.error("Failed to fetch users:", error);
      userListEl.innerHTML = `<li class="text-red-400 p-2">Error loading users. Is the backend running?</li>`;
    }
  }

  /**
   * Renders the list of users in the sidebar.
   * @param {Array<{user_id: string, name: string}>} users - An array of user objects.
   */
  function renderUsers(users) {
    userListEl.innerHTML = ""; // Clear existing list
    users.forEach((user) => {
      const li = document.createElement("li");
      li.dataset.userId = user.user_id;
      li.id = `user-list-item-${user.user_id}`;
      li.className =
        "user-list-item p-2 rounded-md cursor-pointer hover:bg-gray-700 transition-colors flex items-center justify-between";

      const nameAndStatus = document.createElement("div");
      nameAndStatus.className = "flex items-center truncate";

      const statusDot = document.createElement("span");
      statusDot.className = `h-2.5 w-2.5 rounded-full transition-colors mr-3 flex-shrink-0 ${
        activeUsers.has(user.user_id) ? "bg-green-500" : "bg-gray-500"
      }`;
      statusDot.id = `status-${user.user_id}`;

      const nameSpan = document.createElement("span");
      nameSpan.textContent = user.name;
      nameSpan.className = "truncate";
      nameSpan.id = `name-${user.user_id}`;

      nameAndStatus.appendChild(statusDot);
      nameAndStatus.appendChild(nameSpan);

      const renameBtn = document.createElement("button");
      renameBtn.className = "rename-icon text-gray-400 hover:text-white p-1";
      renameBtn.innerHTML = '<i class="ph-fill ph-pencil-simple"></i>';
      renameBtn.onclick = (e) => {
        e.stopPropagation(); // Prevent user selection click event
        openRenameModal(user.user_id, user.name);
      };

      li.appendChild(nameAndStatus);
      li.appendChild(renameBtn);

      li.addEventListener("click", () => {
        handleUserSelection(user.user_id);
      });
      userListEl.appendChild(li);
    });

    // Re-apply selection if the selected user is in the new list
    if (selectedUserId) {
      const selectedLi = document.getElementById(
        `user-list-item-${selectedUserId}`
      );
      if (selectedLi) {
        selectedLi.classList.add("bg-blue-600", "text-white");
      }
    }
  }

  function openRenameModal(userId, currentName) {
    userToRename = userId;
    renameModalText.textContent = `Enter a new name for sender: ${currentName}`;
    renameInput.value = currentName;
    renameModal.classList.remove("hidden");
    renameInput.focus();
  }

  function closeRenameModal() {
    renameModal.classList.add("hidden");
    userToRename = null;
  }

  async function handleRename() {
    if (!userToRename) return;
    const newName = renameInput.value.trim();
    if (newName && newName !== renameInput.placeholder) {
      try {
        const response = await fetch(
          `${API_BASE_URL}/users/${userToRename}/name`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ new_name: newName }),
          }
        );
        if (!response.ok) throw new Error("Failed to rename user.");

        // Update UI immediately
        const nameSpan = document.getElementById(`name-${userToRename}`);
        if (nameSpan) nameSpan.textContent = newName;

        closeRenameModal();
      } catch (error) {
        console.error("Rename failed:", error);
        alert("Failed to rename user. Please try again.");
      }
    }
  }

  /**
   * Handles the logic when a user is selected from the list.
   */
  function handleUserSelection(userId) {
    if (selectedUserId === userId) return;
    selectedUserId = userId;

    document.querySelectorAll("#user-list li").forEach((item) => {
      item.classList.toggle("bg-blue-600", item.dataset.userId === userId);
      item.classList.toggle("text-white", item.dataset.userId === userId);
    });

    const name =
      document.getElementById(`name-${userId}`)?.textContent || userId;
    selectedUserInfoEl.textContent = `Displaying logs for ${name}`;
    logContentEl.innerHTML =
      '<p class="text-gray-500">Loading historical logs...</p>';
    cursorContainer.classList.add("hidden");
    fetchLogs(userId);
  }

  /**
   * Fetches historical logs for a specific user.
   */
  async function fetchLogs(userId) {
    try {
      const response = await fetch(`${API_BASE_URL}/logs/${userId}`);
      if (!response.ok) {
        if (response.status === 404) {
          logContentEl.innerHTML = `<p class="text-gray-500">No historical logs found for this user.</p>`;
          return;
        }
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const logs = await response.json();
      renderLogs(logs);
    } catch (error) {
      console.error(`Failed to fetch logs for ${userId}:`, error);
      logContentEl.innerHTML = `<p class="text-red-400">Error loading logs.</p>`;
    } finally {
      cursorContainer.classList.remove("hidden");
      logContentEl.parentElement.scrollTop =
        logContentEl.parentElement.scrollHeight;
    }
  }

  /**
   * Renders the fetched historical logs into the main content area.
   */
  function renderLogs(logs) {
    logContentEl.innerHTML = "";
    logs.forEach((log) => {
      const logBlock = document.createElement("div");
      logBlock.className = "mb-4";

      const header = document.createElement("div");
      header.className = "text-xs text-gray-500 bg-gray-900 p-1 rounded-t-md";
      const startTime = new Date(log.start).toLocaleString();
      header.textContent = `Log from: ${startTime}`;

      const content = document.createElement("pre");
      content.className = "whitespace-pre-wrap bg-gray-800 p-2 rounded-b-md";
      content.textContent = log.content;

      logBlock.appendChild(header);
      logBlock.appendChild(content);
      logContentEl.appendChild(logBlock);
    });
  }

  /**
   * Establishes and manages the WebSocket connection.
   */
  function connectWebSocket() {
    websocket = new WebSocket(WS_URL);

    websocket.onopen = () => {
      console.log("WebSocket connection established.");
      wsStatusIndicator.classList.replace("bg-red-500", "bg-green-500");
      wsStatusText.textContent = "Connected";
      // Fetch users again in case new users connected while we were disconnected
      fetchUsers();
    };

    websocket.onmessage = (event) => {
      const message = JSON.parse(event.data);

      switch (message.type) {
        case "key_press":
          if (message.from_user_id === selectedUserId) {
            let lastLog = logContentEl.lastElementChild?.querySelector("pre");
            if (
              !lastLog ||
              logContentEl.textContent.includes("No historical logs")
            ) {
              logContentEl.innerHTML = ""; // Clear "No logs" message
              const logBlock = document.createElement("div");
              const content = document.createElement("pre");
              content.className = "whitespace-pre-wrap";
              logBlock.appendChild(content);
              logContentEl.appendChild(logBlock);
              lastLog = content;
            }
            lastLog.textContent += message.data;
            logContentEl.parentElement.scrollTop =
              logContentEl.parentElement.scrollHeight;
          }
          break;

        case "user_active":
        case "user_inactive":
          // Just refetch the whole list to ensure names and statuses are correct
          fetchUsers();
          break;

        case "name_update":
          const nameSpan = document.getElementById(`name-${message.user_id}`);
          if (nameSpan) nameSpan.textContent = message.new_name;
          if (message.user_id === selectedUserId) {
            selectedUserInfoEl.textContent = `Displaying logs for ${message.new_name}`;
          }
          break;
      }
    };

    websocket.onclose = () => {
      console.log("WebSocket connection closed. Retrying in 3 seconds...");
      wsStatusIndicator.classList.replace("bg-green-500", "bg-red-500");
      wsStatusText.textContent = "Reconnecting...";
      setTimeout(connectWebSocket, 3000);
    };

    websocket.onerror = (error) => {
      console.error("WebSocket error:", error);
      websocket.close();
    };
  }

  // --- Event Listeners ---
  cancelRenameBtn.addEventListener("click", closeRenameModal);
  confirmRenameBtn.addEventListener("click", handleRename);

  // --- INITIALIZATION ---
  fetchUsers();
  connectWebSocket();
});
