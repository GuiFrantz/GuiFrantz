(function () {
    "use strict";

    document.documentElement.classList.add("js");

    const setText = (id, value) => { document.getElementById(id).textContent = value; };
    const setHtml = (id, html) => { document.getElementById(id).innerHTML = html; };

    const ICONS = {
        arrow: `<svg class="icon icon-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        github: `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>`,
        linkedin: `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1.6 5.6h3v9.4h-3zM3.1 1a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Zm3.4 4.6h2.9v1.3c.4-.8 1.4-1.5 2.9-1.5 3 0 3.6 2 3.6 4.5V15h-3v-4.6c0-1.1 0-2.5-1.5-2.5s-1.8 1.2-1.8 2.4V15h-3z"/></svg>`
    };

    const repoPath = (url) => url.replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\/$/, "");

    function socialLink({ label, url }) {
        const icon = ICONS[label.toLowerCase()] || "";
        return `<a class="pill" href="${url}" target="_blank" rel="noopener">${icon}<span>${label}</span></a>`;
    }

    function roleEntry({ role, company, period, link, description }) {
        return `
        <article class="card entry" data-reveal>
            <span class="monogram" aria-hidden="true">${company.charAt(0)}</span>
            <div class="entry-body">
                <div class="entry-head">
                    <p class="entry-title">${role}</p>
                    <p class="chip">${period.replace("-", "–")}</p>
                </div>
                <span class="entry-company">${company}${ICONS.arrow}</span>
                ${description ? `<p class="entry-desc">${description}</p>` : ""}
            </div>
            <a class="entry-cover" href="${link}" target="_blank" rel="noopener" aria-label="${role} at ${company}"></a>
        </article>`;
    }

    function projectEntry({ name, description, link, linkLabel }) {
        const isGithub = /github\.com/.test(link);
        return `
        <article class="card entry tile" data-reveal>
            <div class="tile-head">
                <p class="entry-title">${name}</p>
                <span class="tile-arrow">${ICONS.arrow}</span>
            </div>
            ${description ? `<p class="entry-desc">${description}</p>` : ""}
            <p class="tile-foot">${isGithub ? `${ICONS.github}<span>${repoPath(link)}</span>` : `<span>${linkLabel}</span>`}</p>
            <a class="entry-cover" href="${link}" target="_blank" rel="noopener" aria-label="${name} on ${linkLabel || "GitHub"}"></a>
        </article>`;
    }

    function render() {
        const { name, titles, titleSuffix, location, education, footerNote, socials, experience, projects } = CONFIG;

        setText("loaderName", name);
        setText("siteName", name);
        setHtml("title", `<span class="title-word"><span class="title-text">${titles[0]}</span></span> ${titleSuffix}`);
        setText("location", location);
        setText("education", education);
        setHtml("socials", socials.map(socialLink).join(""));

        setHtml("experience", experience.map(roleEntry).join(""));
        setHtml("projects", projects.map(projectEntry).join(""));
        setText("experienceCount", experience.length);
        setText("projectsCount", projects.length);

        setHtml("footer", `<span>© ${new Date().getFullYear()} ${name}</span><span class="footer-sep" aria-hidden="true">·</span><span class="footer-note">${footerNote}</span>`);
    }

    // Cycles the first title word through CONFIG.titles so every visitor sees
    // them all. Only the word fades; the suffix slides over as the word's
    // width animates between the old and new size.
    function rotateTitles(reduced) {
        const titles = CONFIG.titles;
        const word = document.querySelector(".title-word");
        const el = document.querySelector(".title-text");
        if (!el || titles.length < 2) return;
        let i = 0;

        setInterval(() => {
            i = (i + 1) % titles.length;
            if (reduced) {
                el.textContent = titles[i];
                return;
            }
            // Pin the current width so the change to the new width animates.
            word.style.width = `${el.offsetWidth}px`;
            el.classList.add("is-swapping");
            setTimeout(() => {
                el.textContent = titles[i];
                word.style.width = `${el.offsetWidth}px`;
                setTimeout(() => el.classList.remove("is-swapping"), 180);
            }, 150);
        }, 3000);
    }

    // Reveals [data-reveal] elements as they scroll into view, staggering
    // elements that come in together. Returns the update function so the
    // intro can trigger the first reveal pass when the loader lifts.
    function initMotion(reduced) {
        const reveals = reduced ? [] : Array.from(document.querySelectorAll("[data-reveal]"));
        let ticking = false;

        const update = () => {
            ticking = false;
            const vh = window.innerHeight;
            let batch = 0;

            reveals.forEach((el) => {
                if (!el.classList.contains("is-visible") && el.getBoundingClientRect().top < vh * 0.92) {
                    el.style.transitionDelay = `${batch++ * 60}ms`;
                    el.classList.add("is-visible");
                    // Clear the stagger once it has played, so hover
                    // transitions on cards aren't delayed by it.
                    setTimeout(() => { el.style.transitionDelay = ""; }, 600 + batch * 60);
                }
            });
        };

        const onScroll = () => {
            if (!ticking) {
                ticking = true;
                requestAnimationFrame(update);
            }
        };

        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });

        // Safety net: never leave content hidden.
        setTimeout(() => reveals.forEach((el) => el.classList.add("is-visible")), 4000);

        return update;
    }

    // Soft glow that follows the pointer inside whichever card it's over.
    // Mouse-only: touch has no hover, and the glow would just flash on tap.
    function spotlight(reduced) {
        if (reduced || !window.matchMedia("(hover: hover)").matches) return;

        document.addEventListener("pointermove", (e) => {
            const card = e.target.closest(".card");
            if (!card) return;
            const rect = card.getBoundingClientRect();
            card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
            card.style.setProperty("--my", `${e.clientY - rect.top}px`);
        }, { passive: true });
    }

    function intro(reduced, revealUpdate) {
        const body = document.body;
        const finish = () => {
            body.classList.add("is-loaded");
            body.classList.remove("is-loading");
            requestAnimationFrame(revealUpdate);
        };

        if (reduced) {
            finish();
            return;
        }

        // Double rAF so the loader name's initial position paints before animating
        requestAnimationFrame(() => {
            requestAnimationFrame(() => body.classList.add("is-ready"));
        });
        setTimeout(finish, 900);
    }

    function stickyHeader() {
        const header = document.querySelector(".site-header");
        const update = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
        window.addEventListener("scroll", update, { passive: true });
        update();
    }

    document.addEventListener("DOMContentLoaded", () => {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        render();
        rotateTitles(reduced);
        stickyHeader();
        spotlight(reduced);
        intro(reduced, initMotion(reduced));
    });
})();
