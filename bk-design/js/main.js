(() => {
  const loader = document.getElementById("pageLoader");
  const header = document.getElementById("header");
  const navToggle = document.getElementById("navToggle");
  const navLinks = document.querySelectorAll(".nav-link");
  const form = document.getElementById("contactForm");
  const statusEl = document.getElementById("formStatus");
  const yearEl = document.getElementById("year");
  const cursor = document.querySelector(".cursor");
  const cursorDot = document.querySelector(".cursor-dot");

  yearEl.textContent = String(new Date().getFullYear());

  window.addEventListener("load", () => {
    setTimeout(() => loader.classList.add("hide"), 700);
  });

  window.addEventListener(
    "scroll",
    () => {
      header.classList.toggle("scrolled", window.scrollY > 12);
    },
    { passive: true }
  );

  navToggle.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  });

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      document.body.classList.remove("nav-open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Abrir menú");
    });
  });

  const sections = document.querySelectorAll("section[id]");

  const setActiveLink = () => {
    let current = "inicio";
    sections.forEach((section) => {
      const top = section.offsetTop - 120;
      if (window.scrollY >= top) current = section.id;
    });
    navLinks.forEach((link) => {
      const match = link.getAttribute("href") === `#${current}`;
      link.classList.toggle("active", match);
    });
  };

  window.addEventListener("scroll", setActiveLink, { passive: true });

  const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    statusEl.className = "form-status";
    statusEl.textContent = "";

    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim();
    const service = String(data.get("service") || "").trim();
    const message = String(data.get("message") || "").trim();

    const fields = {
      name: form.querySelector("#name").closest(".field"),
      email: form.querySelector("#email").closest(".field"),
      service: form.querySelector("#service").closest(".field"),
      message: form.querySelector("#message").closest(".field"),
    };

    Object.values(fields).forEach((field) => field.classList.remove("error"));

    let valid = true;
    if (!name) {
      fields.name.classList.add("error");
      valid = false;
    }
    if (!isEmail(email)) {
      fields.email.classList.add("error");
      valid = false;
    }
    if (!service) {
      fields.service.classList.add("error");
      valid = false;
    }
    if (message.length < 8) {
      fields.message.classList.add("error");
      valid = false;
    }

    if (!valid) {
      statusEl.classList.add("err");
      statusEl.textContent = "Revisa los campos marcados e inténtalo de nuevo.";
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Enviando…";

    setTimeout(() => {
      submitBtn.disabled = false;
      submitBtn.textContent = "Enviar mensaje";
      form.reset();
      statusEl.classList.add("ok");
      statusEl.textContent =
        "Mensaje listo. Conecta este formulario a tu email o CRM para recibirlo en producción.";
    }, 700);
  });

  const canCustomCursor =
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (canCustomCursor && cursor && cursorDot) {
    let x = 0;
    let y = 0;
    let dx = 0;
    let dy = 0;

    window.addEventListener(
      "mousemove",
      (event) => {
        x = event.clientX;
        y = event.clientY;
        cursorDot.style.left = `${x}px`;
        cursorDot.style.top = `${y}px`;
      },
      { passive: true }
    );

    const loop = () => {
      dx += (x - dx) * 0.18;
      dy += (y - dy) * 0.18;
      cursor.style.left = `${dx}px`;
      cursor.style.top = `${dy}px`;
      requestAnimationFrame(loop);
    };
    loop();

    document.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("mouseenter", () => cursor.classList.add("grow"));
      el.addEventListener("mouseleave", () => cursor.classList.remove("grow"));
    });
  }
})();
