// Submit visitor recipes for admin review

// Submit visitor recipes for admin review
const API_BASE =
    "https://claudes-recipe-importer.nguyenchloet.workers.dev";

const recipeForm = document.getElementById("new-recipe-form");
const showRecipeFormButton = document.getElementById("show-recipe-form");
const recipeFormError = document.getElementById("recipe-form-error");
const recipeContainer = document.getElementById("recipe-container");
const submissionModal = document.getElementById("submission-modal");
const closeSubmissionModal = document.getElementById(
    "close-submission-modal"
);

function createTextElement(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

showRecipeFormButton.addEventListener("click", () => {
    recipeForm.hidden = !recipeForm.hidden;

    showRecipeFormButton.textContent = "+ Add a Recipe";
});

document.getElementById("cancel-recipe-form").addEventListener("click", () => {
    recipeForm.reset();
    recipeForm.hidden = true;
    recipeFormError.textContent = "";

    window.turnstile?.reset();
});

recipeForm.addEventListener("submit", async event => {
    event.preventDefault();

    recipeFormError.textContent = "";

    if (!recipeForm.checkValidity()) {
        recipeFormError.textContent =
            "Please complete all required fields.";

        recipeForm.reportValidity();
        return;
    }

    const ingredients = document
        .getElementById("new-recipe-ingredients")
        .value.trim();

    const directions = document
        .getElementById("new-recipe-directions")
        .value.trim();

    if (!ingredients || !directions) {
        recipeFormError.textContent =
            "Please enter at least one ingredient and one direction.";
        return;
    }

    const turnstileToken = window.turnstile?.getResponse();

    if (!turnstileToken) {
        recipeFormError.textContent =
            "Please complete the security verification.";
        return;
    }

    const formData = new FormData();

    formData.append(
        "contributorName",
        document.getElementById("new-recipe-contributor").value.trim()
    );

    formData.append(
        "name",
        document.getElementById("new-recipe-name").value.trim()
    );

    formData.append(
        "yield",
        document.getElementById("new-recipe-yield").value.trim()
    );

    formData.append("ingredients", ingredients);
    formData.append("directions", directions);

    formData.append(
        "source",
        document.getElementById("new-recipe-source").value.trim()
    );

    formData.append("turnstileToken", turnstileToken);

    const imageFile =
        document.getElementById("new-recipe-image").files[0];

    if (imageFile) {
        formData.append("image", imageFile);
    }

    const submitButton = recipeForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;
    submitButton.textContent = "Submitting...";

    try {
        const response = await fetch(`${API_BASE}/submissions`, {
            method: "POST",
            body: formData
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.error || "Could not submit your recipe."
            );
        }

        recipeForm.reset();
        recipeForm.hidden = true;

        showRecipeFormButton.textContent = "+ Add a Recipe";

        recipeFormError.textContent = "";

        window.turnstile.reset();
        submissionModal.hidden = false;
        closeSubmissionModal.focus();

    } catch (error) {
        recipeFormError.textContent = error.message;

        window.turnstile.reset();

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Submit Recipe";
    }
});

const RECIPE_IMAGES_KEY = "claudesCookbookRecipeImages";

function getRecipeImages() {
    return JSON.parse(localStorage.getItem(RECIPE_IMAGES_KEY) || "{}");
}

function saveRecipeImage(recipeItem, imageData) {
    const recipeImages = getRecipeImages();
    const recipeName = recipeItem.querySelector("h2").textContent.trim();

    recipeImages[recipeName] = imageData;

    localStorage.setItem(
        RECIPE_IMAGES_KEY,
        JSON.stringify(recipeImages)
    );
}

function loadRecipeImages() {
    const recipeImages = getRecipeImages();

    document.querySelectorAll(".recipe-item").forEach(recipeItem => {
        const recipeName = recipeItem.querySelector("h2")?.textContent.trim();
        const image = recipeItem.querySelector(".recipe-image");

        if (recipeName && image && recipeImages[recipeName]) {
            image.src = recipeImages[recipeName];
            image.hidden = false;
        }
    });
}

document.querySelectorAll(".recipe-image-input").forEach(input => {
    input.addEventListener("change", event => {
        const file = event.target.files[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            alert("Please select an image file.");
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            const recipeItem = input.closest(".recipe-item");
            const image = recipeItem.querySelector(".recipe-image");
            const removeButton = recipeItem.querySelector(".remove-recipe-image");
removeButton.hidden = false;

            image.src = reader.result;
            image.hidden = false;
            removeButton.hidden = false;

            saveRecipeImage(recipeItem, reader.result);
        };

        reader.readAsDataURL(file);
    });
});

loadRecipeImages();

document.querySelectorAll(".remove-recipe-image").forEach(button => {
    button.addEventListener("click", () => {
        const recipeItem = button.closest(".recipe-item");
        const recipeName = recipeItem.querySelector("h2").textContent.trim();
        const recipeImages = getRecipeImages();

        delete recipeImages[recipeName];

        localStorage.setItem(
            RECIPE_IMAGES_KEY,
            JSON.stringify(recipeImages)
        );

        const image = recipeItem.querySelector(".recipe-image");
        image.src = "";
        image.hidden = true;
        button.hidden = true;
    });
});

closeSubmissionModal.addEventListener("click", () => {
    submissionModal.hidden = true;
    showRecipeFormButton.focus();
});