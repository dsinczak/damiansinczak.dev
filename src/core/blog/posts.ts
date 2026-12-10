import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run as renderMermaid } from "@mermaid-js/mermaid-cli";
import matter from "gray-matter";
import { z } from "zod";
import { imageMargin, imageWidth, renderMarkdown } from "../rendering/markdown";

const blogDirectory = "content/blog";
const blogAssetsDirectory = "public/blog-assets";
// Let Puppeteer use its managed Chrome by default.  In particular, a detected
// Windows Edge installation can exit immediately when launched by Puppeteer.
// An explicit override remains available for environments that need it.
const browserExecutablePath = process.env.PUPPETEER_EXECUTABLE_PATH;

const frontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  publishedAt: z.coerce.date(),
  updatedAt: z.coerce.date().optional(),
  draft: z.boolean().default(false)
});

export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  publishedAt: Date;
  updatedAt?: Date;
  draft: boolean;
  html: string;
};

/** Read independent blog articles from content/blog, newest first. */
export function getBlogPosts(workspaceRoot = process.cwd()): BlogPost[] {
  const directory = path.resolve(workspaceRoot, blogDirectory);
  if (!fs.existsSync(directory)) return [];

  return findMarkdownFiles(directory)
    .map((sourcePath) => parseBlogPost(sourcePath, directory))
    .sort((left, right) => right.publishedAt.getTime() - left.publishedAt.getTime());
}

export function getPublishedBlogPosts(workspaceRoot = process.cwd()): BlogPost[] {
  return getBlogPosts(workspaceRoot).filter((post) => !post.draft);
}

/** Copy non-Markdown files from content/blog into public/blog-assets, preserving folders. */
export async function prepareBlogAssets(workspaceRoot = process.cwd()): Promise<void> {
  const sourceDirectory = path.resolve(workspaceRoot, blogDirectory);
  const outputDirectory = path.resolve(workspaceRoot, blogAssetsDirectory);

  fs.rmSync(outputDirectory, { recursive: true, force: true });
  if (!fs.existsSync(sourceDirectory)) return;

  copyAssets(sourceDirectory, outputDirectory);
  await prepareMermaidDiagrams(sourceDirectory, outputDirectory);
}

/**
 * Dev-time variant of prepareBlogAssets: nothing is deleted and only diagrams
 * without an SVG yet are rendered. Diagram filenames are content hashes, so an
 * existing SVG is always up to date.
 */
export async function refreshBlogAssets(workspaceRoot = process.cwd()): Promise<void> {
  const sourceDirectory = path.resolve(workspaceRoot, blogDirectory);
  const outputDirectory = path.resolve(workspaceRoot, blogAssetsDirectory);
  if (!fs.existsSync(sourceDirectory)) return;

  copyAssets(sourceDirectory, outputDirectory);
  await prepareMermaidDiagrams(sourceDirectory, outputDirectory, true);
}

function findMarkdownFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return findMarkdownFiles(entryPath);
    return entry.isFile() && path.extname(entry.name).toLowerCase() === ".md" ? [entryPath] : [];
  });
}

function copyAssets(sourceDirectory: string, outputDirectory: string): void {
  for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDirectory, entry.name);
    const outputPath = path.join(outputDirectory, entry.name);

    if (entry.isDirectory()) {
      copyAssets(sourcePath, outputPath);
    } else if (entry.isFile() && path.extname(entry.name).toLowerCase() !== ".md") {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.copyFileSync(sourcePath, outputPath);
    }
  }
}

function parseBlogPost(sourcePath: string, sourceDirectory: string): BlogPost {
  const parsed = matter(fs.readFileSync(sourcePath, "utf8"));
  const metadata = frontmatterSchema.safeParse(parsed.data);

  if (!metadata.success) {
    const filename = path.relative(process.cwd(), sourcePath);
    const issues = metadata.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid blog frontmatter in ${filename}: ${issues}`);
  }

  return {
    slug: path.relative(sourceDirectory, sourcePath).replace(/\\/g, "/").replace(/\.md$/i, ""),
    ...metadata.data,
    html: renderMarkdown(
      rewriteLocalLinks(
        expandImages(replaceMermaidFences(parsed.content, sourcePath, sourceDirectory), sourcePath, sourceDirectory),
        sourcePath,
        sourceDirectory,
        metadata.data.draft
      )
    )
  };
}

const markdownImage = /!\[([^\]]*)\]\(([^\s)]+)\)(?:\{([^}]*)\})?/g;
const lightVariant = /-light(\.[a-z\d]+)$/i;

/**
 * Images that need more than Markdown can express become raw <img> elements:
 * - `{width=50% align=center margin=16px}` right after the image sets its size,
 *   alignment and spacing (see parseImageStyle);
 * - a local `*-light.<ext>` image with a `*-dark.<ext>` sibling becomes a pair of
 *   <img> elements and CSS shows the one matching the active theme. Without a dark
 *   sibling the light image is used alone and a warning is printed.
 * Everything else is left for marked.
 */
function expandImages(markdown: string, sourcePath: string, sourceDirectory: string): string {
  const file = path.relative(process.cwd(), sourcePath);

  return markdown.replace(markdownImage, (match, alt: string, href: string, attributes: string | undefined) => {
    const style = attributes === undefined ? "" : parseImageStyle(attributes, `${file}: ${match}`);
    const src = publicAssetPath(href, sourcePath, sourceDirectory);
    let darkSrc: string | undefined;

    if (src && lightVariant.test(href)) {
      const darkHref = href.replace(lightVariant, "-dark$1");
      if (fs.existsSync(path.resolve(path.dirname(sourcePath), darkHref))) {
        darkSrc = publicAssetPath(darkHref, sourcePath, sourceDirectory);
      } else {
        console.warn(`WARN ${file}: ${href} has no dark variant (${darkHref})`);
      }
    }

    if (!style && !darkSrc) return match;

    const image = (url: string, className?: string) => [
      "<img",
      className ? ` class="${className}"` : "",
      ` src="${escapeAttribute(url)}"`,
      ` alt="${escapeAttribute(alt)}"`,
      style ? ` style="${style}"` : "",
      ">"
    ].join("");

    return darkSrc
      ? image(src!, "themed-img themed-img--light") + image(darkSrc, "themed-img themed-img--dark")
      : image(src ?? href);
  });
}

const marginSides = ["margin", "margin-top", "margin-right", "margin-bottom", "margin-left"] as const;
const alignments: Record<string, string[]> = {
  left: ["margin-right: auto"],
  right: ["margin-left: auto"],
  center: ["margin-left: auto", "margin-right: auto"]
};

/**
 * Supported attributes:
 * - width=<length>                       px, %, rem or em; a bare number means px
 * - align=left|right|center              places the image on its own line
 * - margin=<length>                      all sides; margin-top/-right/-bottom/-left for one side
 * Alignment wins over the horizontal margin on the side(s) it pushes away from.
 */
function parseImageStyle(attributes: string, context: string): string {
  const declarations: string[] = [];
  let alignment: string[] = [];

  for (const attribute of attributes.trim().split(/\s+/).filter(Boolean)) {
    const [key, value = ""] = attribute.split("=");

    if (key === "width") {
      declarations.push(`width: ${cssLength(value, imageWidth, `width "${value}" in ${context}. Use e.g. width=50% or width=320px.`)}`);
    } else if (key === "align") {
      if (!alignments[value]) throw new Error(`Invalid image align "${value}" in ${context}. Use left, right or center.`);
      alignment = alignments[value];
    } else if ((marginSides as readonly string[]).includes(key)) {
      declarations.push(`${key}: ${cssLength(value, imageMargin, `${key} "${value}" in ${context}. Use e.g. ${key}=16px or ${key}=1rem.`)}`);
    } else {
      throw new Error(`Unknown image attribute "${key}" in ${context}. Supported: width, align, ${marginSides.join(", ")}.`);
    }
  }

  if (alignment.length) declarations.push("display: block", ...alignment);
  return declarations.join("; ");
}

function cssLength(value: string, pattern: RegExp, error: string): string {
  const length = /^\d+(?:\.\d+)?$/.test(value) && value !== "0" ? `${value}px` : value;
  if (!pattern.test(length)) throw new Error(`Invalid image ${error}`);
  return length;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Public /blog-assets URL for a link relative to the article, or undefined when it is not a local asset. */
function publicAssetPath(href: string, sourcePath: string, sourceDirectory: string): string | undefined {
  if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(href)) return undefined;

  const absoluteTarget = path.resolve(path.dirname(sourcePath), href);
  const relativeTarget = path.relative(path.resolve(sourceDirectory), absoluteTarget);

  if (relativeTarget.startsWith("..") || path.isAbsolute(relativeTarget)) return undefined;
  return `/blog-assets/${relativeTarget.replace(/\\/g, "/")}`;
}

const mermaidFence = /^\s*```mermaid\s*\r?\n([\s\S]*?)^\s*```\s*$/gm;

type MermaidDiagram = {
  code: string;
  filename: string;
};

/** Replace Mermaid code fences with the static SVG URL generated during the build. */
function replaceMermaidFences(markdown: string, sourcePath: string, sourceDirectory: string): string {
  let index = 0;
  return markdown.replace(mermaidFence, (_, code: string) => {
    const diagram = mermaidDiagram(code, sourcePath, sourceDirectory, index);
    index += 1;
    return `![Diagram](/blog-assets/diagrams/${diagram.filename})`;
  });
}

async function prepareMermaidDiagrams(sourceDirectory: string, outputDirectory: string, onlyMissing = false): Promise<void> {
  for (const sourcePath of findMarkdownFiles(sourceDirectory)) {
    const content = matter(fs.readFileSync(sourcePath, "utf8")).content;
    const diagrams = diagramsIn(content, sourcePath, sourceDirectory);

    for (const diagram of diagrams) {
      const outputPath = path.join(outputDirectory, "diagrams", diagram.filename) as `${string}.svg`;
      if (onlyMissing && fs.existsSync(outputPath)) continue;
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      await renderDiagram(diagram.code, outputPath);
    }
  }
}

function diagramsIn(markdown: string, sourcePath: string, sourceDirectory: string): MermaidDiagram[] {
  let index = 0;
  return [...markdown.matchAll(mermaidFence)].map((match) => {
    const diagram = mermaidDiagram(match[1], sourcePath, sourceDirectory, index);
    index += 1;
    return diagram;
  });
}

function mermaidDiagram(code: string, sourcePath: string, sourceDirectory: string, index: number): MermaidDiagram {
  const identity = `${path.relative(sourceDirectory, sourcePath)}\0${index}\0${code}`;
  const hash = createHash("sha256").update(identity).digest("hex").slice(0, 16);
  return { code: code.trim(), filename: `${hash}.svg` };
}

/**
 * Diagrams are static SVGs shown on both the light and the dark page, so they use
 * a transparent background and mid-tone colours that stay readable on either.
 * Text inside nodes sits on the solid node fill; lines and free text sit on the page.
 */
const diagramTheme = {
  theme: "base",
  themeVariables: {
    background: "transparent",
    fontFamily: "inherit",
    primaryColor: "#d0d7de",
    primaryTextColor: "#1f2328",
    primaryBorderColor: "#6e7781",
    secondaryColor: "#b6d4f2",
    tertiaryColor: "#e6d5b8",
    lineColor: "#8b949e",
    textColor: "#8b949e",
    edgeLabelBackground: "#d0d7de",
    clusterBkg: "transparent",
    clusterBorder: "#8b949e",
    noteBkgColor: "#e6d5b8",
    noteTextColor: "#1f2328",
    actorBkg: "#d0d7de",
    actorTextColor: "#1f2328",
    actorLineColor: "#8b949e",
    signalColor: "#8b949e",
    signalTextColor: "#8b949e",
    labelTextColor: "#1f2328"
  }
} as const;

async function renderDiagram(code: string, outputPath: `${string}.svg`): Promise<void> {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "damiansinczak-mermaid-"));
  const inputPath = path.join(temporaryDirectory, "diagram.mmd");
  const executablePath = browserExecutablePath && fs.existsSync(browserExecutablePath)
    ? browserExecutablePath
    : undefined;

  try {
    fs.writeFileSync(inputPath, code, "utf8");
    await renderMermaid(inputPath, outputPath, {
      quiet: true,
      parseMMDOptions: { backgroundColor: "transparent", mermaidConfig: diagramTheme },
      ...(executablePath ? { puppeteerConfig: { executablePath } } : {})
    });
  } catch (error) {
    throw new Error(`Could not render Mermaid diagram for ${outputPath}: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

/**
 * Markdown files are authored relative to their own folder. Published files live
 * under /blog-assets with the same directory structure, so the author never has
 * to learn a separate web path for images, downloads, or other attachments.
 * Links to other articles (`other-post.md#section`) become their /blog/<slug>/ URL.
 */
function rewriteLocalLinks(markdown: string, sourcePath: string, sourceDirectory: string, isDraft: boolean): string {
  return markdown.replace(/(!?\[[^\]]*\]\()([^\s)]+)([^)]*\))/g, (_, opening: string, href: string, closing: string) => {
    const postHref = opening.startsWith("!") ? undefined : postUrl(href, sourcePath, sourceDirectory, isDraft);
    return `${opening}${postHref ?? publicAssetPath(href, sourcePath, sourceDirectory) ?? href}${closing}`;
  });
}

/** /blog/<slug>/ URL for a relative link to another article, or undefined when the link is not a .md file. */
function postUrl(href: string, sourcePath: string, sourceDirectory: string, isDraft: boolean): string | undefined {
  const hashIndex = href.indexOf("#");
  const target = hashIndex === -1 ? href : href.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : href.slice(hashIndex);
  if (!/\.md$/i.test(target) || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(target)) return undefined;

  const file = path.relative(process.cwd(), sourcePath);
  const absoluteTarget = path.resolve(path.dirname(sourcePath), target);
  const relativeTarget = path.relative(path.resolve(sourceDirectory), absoluteTarget);

  if (relativeTarget.startsWith("..") || path.isAbsolute(relativeTarget) || !fs.existsSync(absoluteTarget)) {
    throw new Error(`Broken article link "${href}" in ${file}: no such article in ${blogDirectory}`);
  }
  if (!isDraft && matter(fs.readFileSync(absoluteTarget, "utf8")).data.draft === true) {
    throw new Error(`Published article ${file} links to draft "${href}"`);
  }

  return `/blog/${relativeTarget.replace(/\\/g, "/").replace(/\.md$/i, "")}/${hash}`;
}
