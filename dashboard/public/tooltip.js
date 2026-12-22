// One shared popover, shown on mouse hover, keyboard focus or tap.
const box = document.createElement("div");
box.className = "tip";
box.setAttribute("role", "tooltip");
box.id = "vg-tip";
box.hidden = true;
document.body.append(box);

const hide = () => { box.hidden = true; };
addEventListener("scroll", hide, true);
addEventListener("keydown", (e) => e.key === "Escape" && hide());

/** rows: [[label, text], ...] */
export function addTip(el, rows) {
  const show = (e) => {
    e.stopPropagation();
    box.replaceChildren(...rows.map(([label, text]) => {
      const p = document.createElement("p");
      const b = document.createElement("strong");
      b.textContent = `${label}: `;
      p.append(b, text);
      return p;
    }));
    box.hidden = false;
    const r = el.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8))}px`;
    const below = r.bottom + 8;
    box.style.top = `${below + box.offsetHeight > innerHeight ? Math.max(8, r.top - box.offsetHeight - 8) : below}px`;
  };
  el.setAttribute("aria-describedby", box.id);
  el.addEventListener("mouseenter", show);
  el.addEventListener("focus", show);
  el.addEventListener("mouseleave", hide);
  el.addEventListener("blur", hide);
  el.addEventListener("click", hide);
}
