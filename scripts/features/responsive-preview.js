/**
 * EchoForm: responsive preview.
 *
 * The live preview beside an editor form, drawn in a sandboxed frame at fit, desktop, tablet, or
 * mobile width, with an expanded view and a link to the saved preview. The frame gets a cleaned
 * copy of the page's preview and its own Content-Security-Policy, so nothing in it can reach the
 * editor, the account, or storage.
 */

import { element, notify } from "../components/ui.js";
import { buildPreviewUrl } from "../utils/urls.js";

/**
 * The frame's document: a copy of the page's preview with every script, frame, link, and event
 * handler removed, the editor styles inlined, and the script that reports the height, allowed by
 * its hash and nothing else.
 */
function previewDocument(root, css, token, scriptHash) {
  const clone = root.cloneNode(true);
  clone.hidden = false;
  clone.removeAttribute("aria-hidden");
  [clone, ...clone.querySelectorAll(".fade-section")].forEach((node) => {
    node.classList.remove("fade-section");
    node.style.transform = "";
    node.style.opacity = "1";
  });
  clone.querySelectorAll("button").forEach((button) => (button.tabIndex = -1));
  // Only the app's measurement script may execute. Remove active content from the visual clone.
  clone
    .querySelectorAll("script,iframe,object,embed,base,link,meta,svg,math")
    .forEach((node) => node.remove());
  for (const node of [clone, ...clone.querySelectorAll("*")]) {
    for (const attribute of [...node.attributes]) {
      if (
        /^on/i.test(attribute.name) ||
        ["srcdoc", "formaction", "action", "href", "target"].includes(
          attribute.name,
        )
      )
        node.removeAttribute(attribute.name);
    }
  }
  const base = new URL("./", location.href).href;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${scriptHash}'; style-src 'unsafe-inline' ${location.origin}; img-src data: https: http:; font-src ${location.origin}; connect-src 'none'; form-action 'none'; base-uri ${location.origin}"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${base}"><style>${css}</style><style>html,body{margin:0;min-height:0;background:#fff;color:#172033}body{padding:16px;display:flow-root;overflow-wrap:anywhere;font:16px/1.6 system-ui,sans-serif;overflow-x:hidden}.landing-preview,.newsletter-preview,.banner-preview{margin:0 auto;max-width:100%;box-shadow:none}.fade-section{opacity:1;transform:none}h1,h2,h3{font-family:system-ui,sans-serif;text-shadow:none}button{pointer-events:none}.landing-preview__services,.landing-preview__testimonials{grid-template-columns:repeat(3,minmax(0,1fr))}@media(max-width:600px){.landing-preview__services,.landing-preview__testimonials{grid-template-columns:1fr}.landing-preview__hero{padding:28px 16px}.landing-preview__hero h2{font-size:30px}}[hidden]{display:none!important}</style></head><body>${clone.outerHTML}<script data-token="${token}">${MEASURE_SCRIPT}</script></body></html>`;
}

/**
 * The one script the frame runs: it reports the page's height to the editor, with the token that
 * proves the message came from this frame. It never changes, so both this frame's policy and the
 * editor pages' Content-Security-Policy can allow it by its hash (the site tests check the pages'
 * hash against this text).
 */
export const MEASURE_SCRIPT =
  "const token=document.currentScript.dataset.token;const send=()=>parent.postMessage({type:'echoform:preview-size',token,height:document.body.scrollHeight+32},'*');new ResizeObserver(send).observe(document.body);addEventListener('load',send);send();";

/** The CSP source for MEASURE_SCRIPT: 'sha256-' and its SHA-256 in base64. */
async function measureHash() {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(MEASURE_SCRIPT),
  );
  return `sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}`;
}

/** The editor's styles as one string, for the frame's inline <style>. */
function loadPreviewStyles() {
  // Inline trusted local CSS: opaque frames must not depend on same-origin stylesheet access.
  return Promise.all(
    ["base/tokens", "base/reset", "base/base", "shared/editor"].map(
      async (name) => {
        const response = await fetch(
          new URL(`../../styles/${name}.css`, import.meta.url),
        );
        if (!response.ok)
          throw new Error(
            "Preview styles could not be loaded. Reload the editor to try again.",
          );
        return response.text();
      },
    ),
  ).then((styles) => styles.join("\n"));
}

/** Builds the preview for the editor page of `type`. Does nothing on a page without one. */
export function initResponsivePreview(type) {
  const previewCard = document.querySelector(".editor-preview-card");
  const root = previewCard?.querySelector(
    "#landing-preview,#newsletter-preview,#banner-preview",
  );
  if (!root) return;
  const heading = previewCard.querySelector("h2");
  const toolbar = element("div", "preview-toolbar");
  const buttons = element("div", "preview-devices");
  buttons.setAttribute("role", "group");
  buttons.setAttribute("aria-label", "Preview viewport");
  const output = element("span", "preview-width");
  output.setAttribute("aria-live", "polite");
  const frame = element("iframe", "device-frame");
  frame.title = `${type === "landingPages" ? "Landing page" : type === "newsletters" ? "Newsletter" : "Banner"} responsive preview`;
  // Opaque origin: preview scripts cannot read the editor, account, or storage.
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("referrerpolicy", "no-referrer");
  const stage = element("div", "device-stage"),
    holder = element("div", "device-holder");
  holder.append(frame);
  stage.append(holder);
  stage.dataset.previewType = type;
  stage.tabIndex = 0;
  stage.setAttribute("role", "region");
  stage.setAttribute("aria-label", "Scrollable preview canvas");
  const link = element(
    "button",
    "btn btn-secondary btn-small",
    "Open saved preview",
  );
  link.type = "button";
  link.addEventListener("click", () => {
    if (document.querySelector(".editor-save-state.is-dirty")) {
      notify(
        "Save your changes first. The full preview shows the last saved version.",
        { error: true },
      );
      return;
    }
    const params = new URLSearchParams(location.search);
    window.open(
      buildPreviewUrl(type, params.get("campaignId"), params.get("assetId")),
      "_blank",
      "noopener,noreferrer",
    );
  });
  const note = element(
    "p",
    "preview-help",
    "Live layout preview. Buttons are visual here. Open the saved preview to test supported interactions.",
  );

  // --- Expanded preview ---
  const expand = element("button", "preview-expand", "Expand preview");
  expand.type = "button";
  expand.setAttribute("aria-pressed", "false");
  const dialog = element("dialog", "preview-dialog");
  dialog.setAttribute("aria-label", "Expanded responsive preview");
  document.body.append(dialog);
  const home = document.createComment("Preview card position");
  previewCard.before(home);
  let expanded = false;
  function toggleExpanded(next) {
    if (next === expanded) return;
    expanded = next;
    previewCard.classList.toggle("is-expanded", next);
    document.documentElement.classList.toggle("has-preview-focus", next);
    expand.textContent = next ? "Close expanded preview" : "Expand preview";
    expand.setAttribute("aria-pressed", String(next));
    if (next) {
      dialog.append(previewCard);
      dialog.showModal();
    } else {
      dialog.close();
      home.after(previewCard);
    }
    scale();
    stage.scrollTop = 0;
    expand.focus({ preventScroll: true });
  }
  expand.addEventListener("click", () => toggleExpanded(!expanded));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    toggleExpanded(false);
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) toggleExpanded(false);
  });
  frame.tabIndex = -1;
  toolbar.append(buttons, output, expand);
  heading?.after(toolbar);
  root.hidden = true;
  root.setAttribute("aria-hidden", "true");

  // --- Device sizes ---
  let width = 0,
    timer,
    contentHeight = 860;
  const previewToken = crypto.randomUUID();
  window.addEventListener("message", (event) => {
    if (
      event.source !== frame.contentWindow ||
      event.data?.token !== previewToken ||
      event.data?.type !== "echoform:preview-size"
    )
      return;
    const height = event.data.height;
    if (!Number.isFinite(height) || height < 1 || height > 100000) return;
    contentHeight = Math.ceil(height);
    scale();
  });
  const modes = [
    { label: "Fit", value: 0 },
    { label: "Desktop", value: 1024 },
    { label: "Tablet", value: 768 },
    { label: "Mobile", value: 375 },
  ];
  const scale = () => {
    stage.dataset.device =
      width === 375 ? "mobile" : width === 768 ? "tablet" : "desktop";
    const available = Math.max(120, stage.clientWidth - 24);
    const requested = width || available;
    const ratio = Math.min(1, available / requested);
    const height = expanded
      ? contentHeight
      : Math.min(860, Math.max(240, contentHeight));
    frame.style.width = `${requested}px`;
    frame.style.height = `${height}px`;
    frame.style.transform = `scale(${ratio})`;
    holder.style.width = `${requested * ratio}px`;
    holder.style.height = `${height * ratio}px`;
    output.textContent = `${Math.round(requested)} px`;
    buttons
      .querySelectorAll("button")
      .forEach((button, index) =>
        button.setAttribute(
          "aria-pressed",
          String(modes[index].value === width),
        ),
      );
  };
  for (const mode of modes) {
    const button = element("button", "preview-device", mode.label);
    button.type = "button";
    button.addEventListener("click", () => {
      width = mode.value;
      scale();
      stage.scrollTo({ top: 0, behavior: "instant" });
    });
    buttons.append(button);
  }

  // --- Rendering the preview ---
  const stylesReady = loadPreviewStyles();
  const hashReady = measureHash();
  let revision = 0;
  const render = async () => {
    const current = ++revision;
    let css, hash;
    try {
      [css, hash] = await Promise.all([stylesReady, hashReady]);
    } catch (error) {
      if (current === revision) notify(error.message, { error: true });
      return;
    }
    if (current !== revision) return;
    frame.srcdoc = previewDocument(root, css, previewToken, hash);
    scale();
  };
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(render, 140);
  }).observe(root, {
    subtree: true,
    attributes: true,
    childList: true,
    characterData: true,
  });
  render();
  previewCard.append(stage, note, link);
  new ResizeObserver(scale).observe(stage);
}
