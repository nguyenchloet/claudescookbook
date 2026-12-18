document.addEventListener("DOMContentLoaded", async () => {
    const track = document.querySelector(".gallery-track");
    const firstSet = document.querySelector(".gallery-set");
    const lightbox = document.querySelector(".gallery-lightbox");

    if (!track || !firstSet || !lightbox) {
        console.error("Gallery elements missing.");
        return;
    }

    // Wait until the original photos have loaded.
    const images = [...firstSet.querySelectorAll("img")];

    await Promise.all(
        images.map(img => {
            if (img.complete) return Promise.resolve();

            return new Promise(resolve => {
                img.addEventListener("load", resolve, { once: true });
                img.addEventListener("error", resolve, { once: true });
            });
        })
    );

    // Duplicate the photo sequence for continuous CSS animation.
    const secondSet = firstSet.cloneNode(true);
    secondSet.setAttribute("aria-hidden", "true");

    secondSet.querySelectorAll("button").forEach(button => {
        button.tabIndex = -1;
    });

    track.appendChild(secondSet);

        // Reset the gallery to the beginning when it reaches the end.
    track.parentElement.addEventListener("scroll", () => {
        const viewport = track.parentElement;

        if (
            viewport.scrollLeft + viewport.clientWidth >=
            viewport.scrollWidth - 2
        ) {
            viewport.scrollTo({
                left: 0,
                behavior: "smooth"
            });
        }
    });

    // Lightbox functionality.
    const lightboxImage = lightbox.querySelector("img");
    const closeButton = lightbox.querySelector(".lightbox-close");

    track.addEventListener("click", event => {
        const button = event.target.closest(".gallery-photo");

        if (!button) return;

        const image = button.querySelector("img");

        lightboxImage.src = image.getAttribute("src");
        lightboxImage.alt = image.alt;

        lightbox.showModal();
    });

    closeButton.addEventListener("click", () => {
        lightbox.close();
    });

    lightbox.addEventListener("click", event => {
        if (event.target === lightbox) {
            lightbox.close();
        }
    });

    lightbox.addEventListener("close", () => {
        lightboxImage.src = "";
    });
});