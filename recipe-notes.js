
const NOTES_API_URL =
    "https://claudes-recipe-importer.nguyenchloet.workers.dev";

const NOTES_STORAGE_KEY = "claudesCookbookNoteTokens";

// Retrieve the private edit tokens saved in this browser.
function getNoteTokens() {
    try {
        return JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY)) || {};
    } catch (error) {
        console.error("Could not read saved note tokens:", error);
        return {};
    }
}

// Save a token for a note so this browser can edit or delete it later.
function saveNoteToken(noteId, token) {
    const tokens = getNoteTokens();
    tokens[noteId] = token;

    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(tokens));
}

// Remove a token after its note is deleted.
function removeNoteToken(noteId) {
    const tokens = getNoteTokens();
    delete tokens[noteId];

    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(tokens));
}

// Make an API request and handle unsuccessful responses.
async function notesRequest(path, options = {}) {
    const response = await fetch(`${NOTES_API_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || `Request failed: ${response.status}`);
    }

    return data;
}

// Create an HTML element without inserting untrusted content as HTML.
function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;
}

// Format a note's timestamp for display.
function formatNoteDate(dateString) {
    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

// Display one note.
function renderNote(note, notesList) {
    const tokens = getNoteTokens();
    const isOwner = Boolean(tokens[note.id]);

    const noteElement = createElement("article", "recipe-note");
    const header = createElement("div", "recipe-note-header");

    const author = createElement("strong", "recipe-note-author", note.author);
    const date = createElement(
        "time",
        "recipe-note-date",
        formatNoteDate(note.created_at)
    );

    date.dateTime = note.created_at;

    header.append(author, date);

    const content = createElement("p", "recipe-note-content", note.content);

    noteElement.append(header, content);

    if (note.updated_at) {
        noteElement.append(
            createElement("small", "recipe-note-edited", "Edited")
        );
    }

    if (isOwner) {
        const actions = createElement("div", "recipe-note-actions");

        const editButton = createElement("button", "edit-note-button", "Edit");
        editButton.type = "button";

        const deleteButton = createElement(
            "button",
            "delete-note-button",
            "Delete"
        );
        deleteButton.type = "button";

        editButton.addEventListener("click", () => {
            showEditForm(note, noteElement);
        });

        deleteButton.addEventListener("click", () => {
            deleteNote(note, noteElement);
        });

        actions.append(editButton, deleteButton);
        noteElement.append(actions);
    }

    notesList.append(noteElement);
}

// Display an inline form for editing an existing note.
function showEditForm(note, noteElement) {
    const existingForm = noteElement.querySelector(".edit-note-form");

    if (existingForm) {
        return;
    }

    const form = createElement("form", "edit-note-form");
    const textarea = document.createElement("textarea");

    textarea.value = note.content;
    textarea.maxLength = 2000;
    textarea.required = true;
    textarea.setAttribute("aria-label", "Edit your note");

    const saveButton = createElement("button", "", "Save Changes");
    saveButton.type = "submit";

    const cancelButton = createElement("button", "", "Cancel");
    cancelButton.type = "button";

    cancelButton.addEventListener("click", () => {
        form.remove();
    });

    form.append(textarea, saveButton, cancelButton);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const content = textarea.value.trim();

        if (!content) {
            return;
        }

        const tokens = getNoteTokens();
        const editToken = tokens[note.id];

        saveButton.disabled = true;

        try {
            await notesRequest(`/notes/${encodeURIComponent(note.id)}`, {
                method: "PUT",
                body: JSON.stringify({
                    content,
                    editToken
                })
            });

            await loadRecipeNotes(
                noteElement.closest(".recipe-notes-section")
                    .dataset.recipeId
            );
        } catch (error) {
            alert(`Could not update note: ${error.message}`);
            saveButton.disabled = false;
        }
    });

    noteElement.append(form);
    textarea.focus();
}

// Delete a note owned by this browser.
async function deleteNote(note, noteElement) {
    if (!confirm("Are you sure you want to delete this note?")) {
        return;
    }

    const tokens = getNoteTokens();
    const editToken = tokens[note.id];

    try {
        await notesRequest(`/notes/${encodeURIComponent(note.id)}`, {
            method: "DELETE",
            body: JSON.stringify({ editToken })
        });

        removeNoteToken(note.id);
        noteElement.remove();
    } catch (error) {
        alert(`Could not delete note: ${error.message}`);
    }
}

// Load all shared notes for one recipe.
async function loadRecipeNotes(recipeId) {
    const section = document.querySelector(
        `.recipe-notes-section[data-recipe-id="${CSS.escape(recipeId)}"]`
    );

    if (!section) {
        return;
    }

    const notesList = section.querySelector(".recipe-notes-list");
    const status = section.querySelector(".recipe-notes-status");

    status.textContent = "Loading notes...";
    notesList.replaceChildren();

    try {
        const data = await notesRequest(
            `/notes?recipeId=${encodeURIComponent(recipeId)}`
        );

        const notes = Array.isArray(data.notes) ? data.notes : [];

        // Ensure notes appear oldest first.
        notes.sort(
            (a, b) => new Date(a.created_at) - new Date(b.created_at)
        );

        notes.forEach((note) => renderNote(note, notesList));

        status.textContent = notes.length
            ? ""
            : "No notes yet. Be the first to add one.";
    } catch (error) {
        console.error(`Could not load notes for ${recipeId}:`, error);
        status.textContent = "Notes could not be loaded. Please try again.";
    }
}

// Submit a new shared note.
async function submitRecipeNote(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const section = form.closest(".recipe-notes-section");
    const recipeId = section.dataset.recipeId;

    const authorInput = form.querySelector(".note-author-input");
    const contentInput = form.querySelector(".note-content-input");
    const submitButton = form.querySelector('button[type="submit"]');
    const status = section.querySelector(".recipe-notes-status");

    const author = authorInput.value.trim();
    const content = contentInput.value.trim();

    if (!author || !content) {
        status.textContent = "Please enter your name and a note.";
        return;
    }

    submitButton.disabled = true;
    status.textContent = "Saving note...";

    try {
        const data = await notesRequest("/notes", {
            method: "POST",
            body: JSON.stringify({
                recipeId,
                author,
                content
            })
        });

        // Store the private token returned by the Worker.
        saveNoteToken(data.note.id, data.editToken);

        contentInput.value = "";

        await loadRecipeNotes(recipeId);
    } catch (error) {
        console.error("Could not submit note:", error);
        status.textContent = `Could not save note: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }
}

// Add the notes interface to each built-in recipe.
function initializeRecipeNotes() {
    const recipes = document.querySelectorAll(
        ".recipe-items > .recipe-item[data-recipe-id]"
    );

    recipes.forEach((recipe) => {
        const recipeId = recipe.dataset.recipeId;

        if (!recipeId || recipe.querySelector(".recipe-notes-section")) {
            return;
        }

        const section = createElement("section", "recipe-notes-section");
        section.dataset.recipeId = recipeId;

        const heading = createElement("h3", "", "Recipe Notes");

        const notesList = createElement("div", "recipe-notes-list");
        const status = createElement("p", "recipe-notes-status");

        const form = createElement("form", "recipe-note-form");

        const authorLabel = createElement("label", "", "Your Name");
        const authorInput = createElement("input", "note-author-input");
        authorInput.type = "text";
        authorInput.maxLength = 60;
        authorInput.required = true;
        authorInput.autocomplete = "name";

        const contentLabel = createElement("label", "", "Your Note");
        const contentInput = createElement("textarea", "note-content-input");
        contentInput.maxLength = 2000;
        contentInput.required = true;

        const submitButton = createElement("button", "", "Add Note");
        submitButton.type = "submit";

        authorLabel.append(authorInput);
        contentLabel.append(contentInput);

        form.append(authorLabel, contentLabel, submitButton);
        form.addEventListener("submit", submitRecipeNote);

        section.append(heading, notesList, status, form);

        recipe.append(section);

        loadRecipeNotes(recipeId);
    });
}

// Initialize after the page has loaded.
document.addEventListener("DOMContentLoaded", initializeRecipeNotes);
