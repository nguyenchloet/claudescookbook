
(() => {
  "use strict";

  const API_BASE = "https://claudes-recipe-importer.nguyenchloet.workers.dev";
  const SESSION_KEY = "claudesCookbookAdminToken";

  const $ = id => document.getElementById(id);
  const loginPanel = $("login-panel");
  const dashboardPanel = $("dashboard-panel");
  const loginForm = $("login-form");
  const loginError = $("login-error");
  const passwordInput = $("admin-password");
  const logoutButton = $("logout-button");
  const refreshButton = $("refresh-button");
  const pendingCount = $("pending-count");
  const dashboardMessage = $("dashboard-message");
  const submissionList = $("submission-list");
  const editDialog = $("edit-dialog");
  const editForm = $("edit-form");
  const editError = $("edit-error");

  let recipes = [];
  let imageObjectUrls = [];

  const token = () => sessionStorage.getItem(SESSION_KEY);

  function message(element, text, error = false) {
    element.textContent = text;
    element.classList.toggle("error-message", error);
  }

  function clearImageUrls() {
    imageObjectUrls.forEach(url => URL.revokeObjectURL(url));
    imageObjectUrls = [];
  }

  function endSession() {
    sessionStorage.removeItem(SESSION_KEY);
    recipes = [];
    clearImageUrls();
    loginPanel.hidden = false;
    dashboardPanel.hidden = true;
  }

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (token()) headers.set("Authorization", `Bearer ${token()}`);

    const response = await fetch(`${API_BASE}${path}`, {...options, headers});
    const type = response.headers.get("content-type") || "";
    const data = type.includes("application/json") ? await response.json() : {};

    if (response.status === 401) {
      endSession();
      throw new Error("Your admin session expired. Please sign in again.");
    }

    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}).`);
    }

    return {response, data};
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function listValue(value) {
    if (Array.isArray(value)) return value;
    if (typeof value !== "string") return [];

    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function dateLabel(value) {
    const date = new Date(value);

    return value && !Number.isNaN(date.getTime())
      ? date.toLocaleString()
      : "Date unavailable";
  }

  async function loadImage(recipe, image, placeholder) {
    if (!recipe.image_key) {
      placeholder.textContent = "No image submitted";
      return;
    }

    try {
      const {response} = await api(
        `/admin/recipes/${encodeURIComponent(recipe.id)}/image`
      );

      const url = URL.createObjectURL(await response.blob());

      imageObjectUrls.push(url);
      image.src = url;
      image.hidden = false;
      placeholder.hidden = true;

    } catch (error) {
      placeholder.textContent = error.message;
    }
  }

  function recipeCard(recipe) {
    const card = element("article", "submission-card");
    const content = element("div", "submission-content");
    const media = element("div", "submission-media");

    const image = element("img", "submission-image");
    image.alt = `Submitted photo for ${recipe.name || "recipe"}`;
    image.hidden = true;

    const placeholder = element(
      "div",
      "no-image",
      "Checking for submitted image…"
    );

    media.append(image, placeholder);

    content.append(
      element("h2", "", recipe.name || "Untitled recipe"),
      element(
        "p",
        "submission-meta",
        `Submitted by ${recipe.contributor_name || "Unknown"} · ${dateLabel(recipe.created_at)}`
      ),
      element(
        "p",
        "submission-preview",
        `Yield: ${recipe.yield || "Not provided"}`
      ),
      element(
        "p",
        "submission-preview",
        `${listValue(recipe.ingredients).length} ingredients`
      ),
      element(
        "p",
        "submission-preview",
        `${listValue(recipe.directions).length} direction steps`
      )
    );

    const actions = element("div", "card-actions");

    const edit = element(
      "button",
      "admin-button secondary-button",
      "Edit"
    );

    edit.type = "button";
    edit.addEventListener("click", () => openEditor(recipe));

    const approve = element(
      "button",
      "admin-button approve-button",
      "Approve"
    );

    approve.type = "button";
    approve.addEventListener(
      "click",
      () => changeStatus(recipe, "approve", approve)
    );

    const reject = element(
      "button",
      "admin-button reject-button",
      "Reject"
    );

    reject.type = "button";
    reject.addEventListener(
      "click",
      () => changeStatus(recipe, "reject", reject)
    );

    actions.append(edit, approve, reject);
    content.append(actions);
    card.append(content, media);

    loadImage(recipe, image, placeholder);

    return card;
  }

  function render() {
    clearImageUrls();
    submissionList.replaceChildren();

    pendingCount.textContent =
      `${recipes.length} pending recipe${recipes.length === 1 ? "" : "s"}`;

    if (!recipes.length) {
      submissionList.append(
        element(
          "div",
          "empty-state",
          "There are no pending submissions."
        )
      );

      return;
    }

    recipes.forEach(recipe => {
      submissionList.append(recipeCard(recipe));
    });
  }

  async function loadRecipes() {
    refreshButton.disabled = true;
    message(dashboardMessage, "Loading submissions…");

    try {
      const {data} = await api("/admin/recipes");

      recipes = Array.isArray(data.recipes)
        ? data.recipes
        : [];

      render();
      message(dashboardMessage, "");

    } catch (error) {
      message(dashboardMessage, error.message, true);

    } finally {
      refreshButton.disabled = false;
    }
  }

  async function changeStatus(recipe, action, button) {
    const verb = action === "approve" ? "approve" : "reject";

    if (!window.confirm(
      `Are you sure you want to ${verb} "${recipe.name}"?`
    )) {
      return;
    }

    button.disabled = true;

    try {
      await api(
        `/admin/recipes/${encodeURIComponent(recipe.id)}/${action}`,
        {method: "POST"}
      );

      message(
        dashboardMessage,
        action === "approve"
          ? "Recipe approved."
          : "Recipe rejected."
      );

      await loadRecipes();

    } catch (error) {
      message(dashboardMessage, error.message, true);
      button.disabled = false;
    }
  }

  function openEditor(recipe) {
    $("edit-recipe-id").value = recipe.id;
    $("edit-contributor").value = recipe.contributor_name || "";
    $("edit-name").value = recipe.name || "";
    $("edit-yield").value = recipe.yield || "";

    $("edit-ingredients").value =
      listValue(recipe.ingredients).join("\n");

    $("edit-directions").value =
      listValue(recipe.directions).join("\n");

    $("edit-source").value = recipe.source || "";

    message(editError, "");
    editDialog.showModal();
  }

  function closeEditor() {
    editDialog.close();
    editForm.reset();
  }

  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    message(loginError, "");

    const button = loginForm.querySelector(
      'button[type="submit"]'
    );

    button.disabled = true;

    try {
      const response = await fetch(`${API_BASE}/admin/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          password: passwordInput.value
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Sign-in failed.");
      }

      sessionStorage.setItem(SESSION_KEY, data.token);
      passwordInput.value = "";

      loginPanel.hidden = true;
      dashboardPanel.hidden = false;

      await loadRecipes();

    } catch (error) {
      message(loginError, error.message, true);

    } finally {
      button.disabled = false;
    }
  });

  editForm.addEventListener("submit", async event => {
    event.preventDefault();
    message(editError, "");

    const id = $("edit-recipe-id").value;

    const button = editForm.querySelector(
      'button[type="submit"]'
    );

    const payload = {
      contributorName: $("edit-contributor").value,
      name: $("edit-name").value,
      yield: $("edit-yield").value,

      ingredients: $("edit-ingredients").value
        .split(/\r?\n/)
        .map(x => x.trim())
        .filter(Boolean),

      directions: $("edit-directions").value
        .split(/\r?\n/)
        .map(x => x.trim())
        .filter(Boolean),

      source: $("edit-source").value
    };

    button.disabled = true;

    try {
      await api(
        `/admin/recipes/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        }
      );

      closeEditor();

      message(
        dashboardMessage,
        "Recipe changes saved."
      );

      await loadRecipes();

    } catch (error) {
      message(editError, error.message, true);

    } finally {
      button.disabled = false;
    }
  });

  refreshButton.addEventListener("click", loadRecipes);

  logoutButton.addEventListener("click", async () => {
    const currentToken = token();

    try {
      if (currentToken) {
        await fetch(`${API_BASE}/admin/logout`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${currentToken}`
          }
        });
      }

    } finally {
      endSession();
    }
  });

  $("close-edit-button").addEventListener(
    "click",
    closeEditor
  );

  $("cancel-edit-button").addEventListener(
    "click",
    closeEditor
  );

  editDialog.addEventListener("click", event => {
    if (event.target === editDialog) {
      closeEditor();
    }
  });

  async function initialize() {
    if (!token()) {
      loginPanel.hidden = false;
      dashboardPanel.hidden = true;
      return;
    }

    try {
      await api("/admin/session");

      loginPanel.hidden = true;
      dashboardPanel.hidden = false;

      await loadRecipes();

    } catch {
      endSession();
    }
  }

  initialize();

})();
