/**
 * EchoForm: editor workspace.
 *
 * Shared editor tools: Setup, Content, and Design tabs, the errors and upload hints, and a contrast
 * warning for the text and background colors. The responsive preview beside the form is its own
 * module (responsive-preview.js).
 */

import { contrastRatio } from "../utils/colors.js";
import { element } from "../components/ui.js";
import { initResponsivePreview } from "./responsive-preview.js";

/**
 * Uploaded images are saved as data URLs in the same field as a typed image URL. Instead of a
 * long "data:image/webp;base64,…" string, the field then shows a thumbnail with a Remove button.
 */
function showUploadedImages(form) {
  for (const input of form.querySelectorAll('input[type="text"][id$="-url"]')) {
    if (!/image|logo/.test(input.id)) continue;

    const chip = element("div", "upload-chip");
    const thumb = element("img", "upload-chip__thumb");
    thumb.alt = "";
    const remove = element("button", "upload-chip__remove", "Remove");
    remove.type = "button";
    remove.setAttribute("aria-label", "Remove the uploaded image");
    chip.append(thumb, element("span", "", "Uploaded image"), remove);
    input.after(chip);

    const sync = () => {
      const uploaded = input.value.startsWith("data:");
      input.hidden = uploaded;
      chip.hidden = !uploaded;
      if (uploaded) thumb.src = input.value;
      else thumb.removeAttribute("src");
    };
    remove.addEventListener("click", () => {
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    });
    input.addEventListener("input", sync);
    sync();
  }
}

/**
 * Organizes an editor form into Setup, Content, and Design tabs without changing its fields,
 * values, or page event handlers. Returns the tab groups and a function that opens one.
 */
function organizeTabs(form, type) {
  const sections = [...form.querySelectorAll(":scope > section")];
  const tablist = element("div", "editor-tabs");
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Editor settings");
  const groups = ["Setup", "Content", "Design"].map((label, index) => {
    const panel = element("div", "editor-tab-panel");
    panel.id = `${form.id}-panel-${index}`;
    panel.setAttribute("role", "tabpanel");
    panel.tabIndex = 0;
    const tab = element("button", "editor-tab", label);
    tab.type = "button";
    tab.id = `${form.id}-tab-${index}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", tab.id);
    tablist.append(tab);
    return { tab, panel };
  });
  const choose = (index) =>
    groups.forEach((group, at) => {
      const selected = at === index;
      group.tab.setAttribute("aria-selected", String(selected));
      group.tab.tabIndex = selected ? 0 : -1;
      group.panel.hidden = !selected;
    });
  groups.forEach((group, index) => {
    group.tab.addEventListener("click", () => choose(index));
    group.tab.addEventListener("keydown", (event) => {
      let next = index;
      if (event.key === "ArrowRight") next = (index + 1) % groups.length;
      else if (event.key === "ArrowLeft")
        next = (index + groups.length - 1) % groups.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = groups.length - 1;
      else return;
      event.preventDefault();
      choose(next);
      groups[next].tab.focus();
    });
  });
  for (const section of sections) {
    const heading =
      section.querySelector("h3")?.textContent.toLowerCase() || "";
    const target = /general/.test(heading)
      ? 0
      : /background|styles|placement/.test(heading)
        ? 2
        : 1;
    groups[target].panel.append(section);
  }
  // Hero color controls belong with appearance, even when their original markup was in Content.
  const colors = [...groups[1].panel.querySelectorAll('input[type="color"]')];
  if (colors.length) {
    const appearance = element("section");
    appearance.append(
      element(
        "h3",
        "editor-section-subtitle",
        type === "landingPages" ? "Hero colors" : "Promotion colors",
      ),
    );
    for (const input of colors) {
      const row = input.closest(".form-row");
      if (row) appearance.append(row);
    }
    groups[2].panel.prepend(appearance);
  }
  form.querySelectorAll(":scope > hr").forEach((node) => node.remove());
  const anchor = form.querySelector(".editor-actions,.form-global-error");
  form.insertBefore(tablist, form.firstChild);
  for (const group of groups) form.insertBefore(group.panel, anchor);
  choose(0);
  return { groups, choose };
}

/** On an invalid save, opens the tab of the first error and focuses its field. */
function focusFirstError(form, { groups, choose }) {
  document.addEventListener("editor:invalid", () => {
    const error = [...form.querySelectorAll(".field-error")].find((node) =>
      node.textContent.trim(),
    );
    const panel = error?.closest(".editor-tab-panel");
    const index = groups.findIndex((group) => group.panel === panel);
    if (index >= 0) choose(index);
    const input = error
      ?.closest(".form-row")
      ?.querySelector("input,textarea,select");
    if (input) {
      input.setAttribute("aria-invalid", "true");
      if (error.id) input.setAttribute("aria-describedby", error.id);
      input.focus();
    } else
      form
        .querySelector('[role="alert"]:not([hidden])')
        ?.scrollIntoView({ block: "center" });
  });
  form.addEventListener("input", (event) =>
    event.target.removeAttribute("aria-invalid"),
  );
}

/** Adds the accepted formats and size under every image upload. */
function addUploadHints(form) {
  form.querySelectorAll('input[type="file"]').forEach((input) => {
    const note = element(
      "small",
      "editor-upload-hint",
      "JPG, PNG, WebP, or GIF · up to 2 MB. Images are resized for browser storage.",
    );
    note.id = `${input.id}-hint`;
    input.setAttribute("aria-describedby", note.id);
    input.after(note);
  });
}

/** Warns when the text and background colors are hard to read together. */
function addContrastWarning(form, panel) {
  const foreground = form.querySelector(
    "#newsletter-text-color,#hero-text-color",
  );
  const background = form.querySelector("#newsletter-bg-color,#hero-bg-color");
  if (foreground && background) {
    const feedback = element("p", "contrast-feedback");
    feedback.setAttribute("role", "status");
    panel.prepend(feedback);
    const check = () => {
      const ratio = contrastRatio(foreground.value, background.value);
      feedback.textContent =
        ratio < 4.5
          ? "Low text contrast. Adjust the text or background color for easier reading."
          : "Text contrast looks good for normal-sized text.";
      feedback.classList.toggle("is-low", ratio < 4.5);
    };
    form.addEventListener("input", check);
    form.addEventListener("change", check);
    check();
  }
}

/**
 * Sets up an editor form: uploaded image chips, the tabs, the error handling, the upload hints,
 * the contrast warning, and the responsive preview.
 */
export function initEditorWorkspace(form, type) {
  if (!form) return;
  showUploadedImages(form);
  const tabs = organizeTabs(form, type);
  focusFirstError(form, tabs);
  addUploadHints(form);
  addContrastWarning(form, tabs.groups[2].panel);
  initResponsivePreview(type);
}
