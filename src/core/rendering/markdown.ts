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
     *   :::code-group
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
      const match = /^:::code-group[ \t]*\n([\s\S]*?)\n:::[ \t]*(?:\n|$)/.exec(src);
      if (!match) return undefined;

      const tokens = this.lexer.blockTokens(match[1]).filter((token) => token.type !== "space");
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
        tokens
      };
    },
    renderer(token) {
      const variants = this.parser.parse(token.tokens ?? []).replaceAll('<div class="code-block"', '<div class="code-block code-block--grouped"');
      return `<div class="code-group" data-code-group data-default-tab="${token.defaultIndex}">${variants}</div>\n`;
    }
  }],
  renderer: {
    code({ text, lang }) {
      const { language: requestedLanguage, title } = codeInfo(lang);
      const language = hljs.getLanguage(requestedLanguage) ? requestedLanguage : "text";
      const highlighted = language === "text"
        ? escapeHtml(text)
        : hljs.highlight(text, { language }).value;
      const lineNumbers = Array.from({ length: Math.max(1, text.split(/\r?\n/).length) }, (_, index) => index + 1).join("\n");
      const label = languageLabel(requestedLanguage);
      const tabTitle = title || label;

      return `<div class="code-block" data-language="${escapeHtml(requestedLanguage)}" data-tab-title="${escapeHtml(tabTitle)}">
        <div class="code-block__header">
          <span>${label}${title ? `<span class="code-block__title">${escapeHtml(title)}</span>` : ""}</span>
          <button type="button" class="code-block__copy" data-copy-code aria-label="Copy ${label} code">Copy</button>
        </div>
        <div class="code-block__body">
          <pre class="code-block__numbers" aria-hidden="true">${lineNumbers}</pre>
          <pre class="code-block__pre"><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>
        </div>
      </div>`;
    }
  }
});

export const imageWidth = /^\d+(?:\.\d+)?(?:px|%|rem|em)$/;
export const imageMargin = /^(?:0|\d+(?:\.\d+)?(?:px|%|rem|em))$/;
const imageMarginOrAuto = new RegExp(`${imageMargin.source}|^auto$`);

export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "button"]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      "*": ["class", "data-language", "data-tab-title"],
      div: ["data-code-group", "data-default-tab"],
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "style"],
      pre: ["aria-hidden"],
      button: ["type", "class", "data-copy-code", "aria-label"]
    },
    allowedStyles: {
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

/** Fence info string: "<language> [title words] [{default}]". */
function codeInfo(lang: string | undefined): { language: string; title: string; isDefault: boolean } {
  const [first = "", ...rest] = (lang ?? "").trim().split(/\s+/);
  const remainder = rest.join(" ");
  const isDefault = /(?:^|\s)\{default\}$/.test(remainder);
  return {
    language: first.toLowerCase() || "text",
    title: remainder.replace(/(?:^|\s)\{default\}$/, "").trim(),
    isDefault
  };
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
