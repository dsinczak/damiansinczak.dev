import { marked, type Tokens } from "marked";
import hljs from "highlight.js";
import sanitizeHtml from "sanitize-html";

/**
 * Optional side story, rendered as a boxed <aside>:
 *
 *   :::aside Case study
 *   Any **markdown**, multiple paragraphs.
 *   :::
 */
marked.use({
  extensions: [{
    name: "aside",
    level: "block",
    start: (src) => src.match(/^:::aside/m)?.index,
    tokenizer(src) {
      const match = /^:::aside[ \t]*([^\n]*)\n([\s\S]*?)\n:::[ \t]*(?:\n|$)/.exec(src);
      if (!match) return undefined;
      return {
        type: "aside",
        raw: match[0],
        title: match[1].trim(),
        tokens: this.lexer.blockTokens(match[2])
      };
    },
    renderer(token) {
      const title = token.title ? `<p class="post-aside__title">${escapeHtml(token.title)}</p>` : "";
      return `<aside class="post-aside">${title}${this.parser.parse(token.tokens ?? [])}</aside>\n`;
    }
  }, {
    /**
     * Variants of the same snippet, shown as tabs (BlogShell.astro builds the tab bar;
     * without JavaScript every variant stays visible under its own title):
     *
     *   :::code-group {max-height=420px}
     *   ```python OpenAI
     *   ...
     *   ```
     *   ```java Spring AI {default}
     *   ...
     *   ```
     *   :::
     */
    name: "codeGroup",
    level: "block",
    start: (src) => src.match(/^:::code-group/m)?.index,
    tokenizer(src) {
      const match = /^:::code-group[ \t]*([^\n]*)\n([\s\S]*?)\n:::[ \t]*(?:\n|$)/.exec(src);
      if (!match) return undefined;

      const { maxHeight } = parseCodeGroupHeader(match[1]);

      const tokens = this.lexer.blockTokens(match[2]).filter((token) => token.type !== "space");
      const stray = tokens.find((token) => token.type !== "code");
      if (stray || tokens.length === 0) {
        throw new Error(`:::code-group may contain only fenced code blocks, found ${stray ? `"${stray.raw.trim().slice(0, 40)}"` : "nothing"}`);
      }

      const infos = tokens.map((token) => codeInfo((token as Tokens.Code).lang));
      const titles = infos.map((info) => info.title || languageLabel(info.language));
      const duplicate = titles.find((title, index) => titles.indexOf(title) !== index);
      if (duplicate) throw new Error(`:::code-group has two tabs titled "${duplicate}"; give each fence a distinct title`);

      const defaults = infos.flatMap((info, index) => (info.isDefault ? [index] : []));
      if (defaults.length > 1) throw new Error(`:::code-group marks ${defaults.length} tabs as {default}; mark at most one`);

      return {
        type: "codeGroup",
        raw: match[0],
        defaultIndex: defaults[0] ?? 0,
        maxHeight,
        tokens
      };
    },
    renderer(token) {
      let variants = this.parser.parse(token.tokens ?? []).replaceAll('<div class="code-block"', '<div class="code-block code-block--grouped"');
      if (token.maxHeight) {
        variants = variants.replaceAll('<div class="code-block__body">', `<div class="code-block__body" style="max-height:${token.maxHeight}">`);
      }
      return `<div class="code-group" data-code-group data-default-tab="${token.defaultIndex}">${variants}</div>\n`;
    }
  }],
  renderer: {
    code({ text, lang }) {
      const { language: requestedLanguage, title, maxHeight } = codeInfo(lang);
      const language = hljs.getLanguage(requestedLanguage) ? requestedLanguage : "text";
      const highlighted = language === "text"
        ? escapeHtml(text)
        : hljs.highlight(text, { language }).value;
      const lineNumbers = Array.from({ length: Math.max(1, text.split(/\r?\n/).length) }, (_, index) => index + 1).join("\n");
      const label = languageLabel(requestedLanguage);
      const tabTitle = title || label;
      const bodyStyle = maxHeight ? ` style="max-height:${maxHeight}"` : "";

      return `<div class="code-block" data-language="${escapeHtml(requestedLanguage)}" data-tab-title="${escapeHtml(tabTitle)}">
        <div class="code-block__header">
          <span>${label}${title ? `<span class="code-block__title">${escapeHtml(title)}</span>` : ""}</span>
          <button type="button" class="code-block__copy" data-copy-code aria-label="Copy ${label} code">Copy</button>
        </div>
        <div class="code-block__body"${bodyStyle}>
          <pre class="code-block__numbers" aria-hidden="true">${lineNumbers}</pre>
          <pre class="code-block__pre"><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>
        </div>
      </div>`;
    }
  }
});

export const imageWidth = /^\d+(?:\.\d+)?(?:px|%|rem|em)$/;
export const imageMargin = /^(?:0|\d+(?:\.\d+)?(?:px|%|rem|em))$/;
export const codeMaxHeight = /^\d+(?:\.\d+)?(?:px|rem|em|d?vh)$/;
const imageMarginOrAuto = new RegExp(`${imageMargin.source}|^auto$`);

export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "button"]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      "*": ["class", "data-language", "data-tab-title"],
      div: ["data-code-group", "data-default-tab", "style"],
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "style"],
      pre: ["aria-hidden"],
      button: ["type", "class", "data-copy-code", "aria-label"]
    },
    allowedStyles: {
      div: {
        "max-height": [codeMaxHeight]
      },
      img: {
        width: [imageWidth],
        display: [/^block$/],
        margin: [imageMargin],
        "margin-top": [imageMargin],
        "margin-right": [imageMarginOrAuto],
        "margin-bottom": [imageMargin],
        "margin-left": [imageMarginOrAuto]
      }
    }
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseCodeGroupHeader(raw: string): { maxHeight?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (!/^(?:\{[^}]*\}\s*)+$/.test(trimmed)) {
    throw new Error(`Invalid :::code-group header "${trimmed}". Use e.g. :::code-group {max-height=420px}.`);
  }

  let maxHeight: string | undefined;
  for (const [, group] of trimmed.matchAll(/\{([^}]*)\}/g)) {
    for (const token of group.trim().split(/\s+/).filter(Boolean)) {
      const [key, ...rest] = token.split("=");
      if (key === "max-height" && rest.length > 0) {
        maxHeight = parseCodeMaxHeight(rest.join("="));
      } else {
        throw new Error(`Unknown :::code-group attribute "${token}". Supported: max-height=<length>.`);
      }
    }
  }
  return { maxHeight };
}

/** Fence info string: "<language> [title words] [{default} {max-height=<length>}]". */
function codeInfo(lang: string | undefined): { language: string; title: string; isDefault: boolean; maxHeight?: string } {
  const trimmed = (lang ?? "").trim();
  const optionsMatch = /((?:(?:^|\s)\{[^}]*\})+)$/.exec(trimmed);
  const head = optionsMatch ? trimmed.slice(0, optionsMatch.index).trim() : trimmed;
  const [first = "", ...rest] = head.split(/\s+/);

  let isDefault = false;
  let maxHeight: string | undefined;

  if (optionsMatch) {
    for (const [, group] of optionsMatch[1].matchAll(/\{([^}]*)\}/g)) {
      for (const token of group.trim().split(/\s+/).filter(Boolean)) {
        if (token === "default") {
          isDefault = true;
        } else if (token.startsWith("max-height=")) {
          maxHeight = parseCodeMaxHeight(token.slice("max-height=".length));
        } else {
          throw new Error(`Unknown code block attribute "${token}". Supported: default, max-height=<length>.`);
        }
      }
    }
  }

  return {
    language: first.toLowerCase() || "text",
    title: rest.join(" ").trim(),
    isDefault,
    maxHeight
  };
}

function parseCodeMaxHeight(value: string): string {
  const length = /^\d+(?:\.\d+)?$/.test(value) && Number(value) > 0 ? `${value}px` : value;
  if (!codeMaxHeight.test(length) || Number.parseFloat(length) <= 0) {
    throw new Error(`Invalid code max-height "${value}". Use px, rem, em, vh or dvh, e.g. max-height=420px.`);
  }
  return length;
}

function languageLabel(language: string): string {
  const labels: Record<string, string> = {
    ts: "TypeScript",
    js: "JavaScript",
    sh: "Shell",
    html: "HTML",
    css: "CSS",
    json: "JSON",
    diff: "Diff",
    text: "Text"
  };
  return labels[language] ?? language.toUpperCase();
}
