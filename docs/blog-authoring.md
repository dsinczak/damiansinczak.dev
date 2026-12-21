# Blog authoring

Place one Markdown file per article in `content/blog/`. Its filename becomes
the article URL: `my-article.md` becomes `/blog/my-article/`.

Every article requires this frontmatter:

```md
---
title: A clear article title
publishedAt: 2026-09-02
description: A short summary shown in the post menu, limited to two lines.
---

Your article content in Markdown starts here.
```

Posts are ordered by `publishedAt`, newest first. Add `draft: true` to keep an
article out of the public post list and generated site.

While `npm run dev` is running, saving any file under `content/blog/` (an
article, an image, a new Mermaid diagram) refreshes the page in the browser; no
restart needed.

## Images and attachments

Folders are supported. Keep an article's images or other linked files anywhere
inside `content/blog/` and link them normally from Markdown, relative to the
article file:

```md
![Description](./my-article/diagram.png)
[Download the source](./my-article/example.zip)
```

On build, every non-Markdown file is copied to `/blog-assets/` with the same
folder structure. Local Markdown links are automatically rewritten to that
public path.

## Links to other articles

Link to another article by its `.md` file, relative to the current article:

```md
[Previous part](./i-know-your-name-agent-loop.md)
```

On build the link becomes the article URL (`/blog/i-know-your-name-agent-loop/`),
so it works both in your editor or on GitHub and on the site. The build fails if
the target file does not exist, or if a published article links to a draft.

## Light and dark images

To show a different image depending on the page theme, save both variants
next to each other with `-light` and `-dark` suffixes and reference the light
one:

```md
![Screenshot](./my-article/screenshot-light.webp)
```

If `screenshot-dark.webp` exists in the same folder, the page renders both and
shows the one matching the active theme (system preference or the theme menu).
Without a dark sibling the light image is shown as usual and the build prints a
warning.

## Image size, alignment and margin

Images fill the article width by default (never more than their natural size).
Add `{...}` directly after an image, with space-separated attributes in any order:

```md
![Screenshot](./my-article/screenshot.webp){width=60% align=center}
![Logo](./my-article/logo.png){width=200px align=right margin=16px}
![Chart](./my-article/chart.png){margin-top=0 margin-bottom=2rem}
```

| Attribute | Values | Effect |
|---|---|---|
| `width` | length | Image width. |
| `align` | `left`, `right`, `center` | Places the image on its own line at that position. |
| `margin` | length or `0` | Space on all four sides. |
| `margin-top`, `margin-right`, `margin-bottom`, `margin-left` | length or `0` | Space on one side; overrides `margin` for that side. |

Lengths use `%`, `px`, `rem` or `em`; a bare number means pixels. Alignment
takes over the horizontal margin on the side it pushes away from (`center`
takes both), so `align=right margin-right=32px` keeps 32px from the right edge.
The image still shrinks on narrow screens. An invalid value fails the build.
Works for light/dark pairs too.

Clicking any article image opens it full size in a lightbox; any click closes
it. Images wrapped in a link keep following the link instead.

## Side stories (asides)

Put an optional detour - a case study, a war story, background - in a boxed
side story so readers can skip it while skimming:

```md
:::aside Case study: Athena → Snowflake
Any **Markdown**, including multiple paragraphs, lists and code.
:::
```

The text after `:::aside` is an optional title. The closing `:::` must be on
its own line. Leave a sentence or two in the main text that carries the point,
so skipping the box loses nothing.

## Code blocks

Fenced code blocks get syntax highlighting, line numbers, a language label and
a Copy button. Name the language after the opening fence (` ```java `); an
unknown or missing language is shown as plain text.

Anything after the language is a title, shown next to the language label:
` ```java Spring AI `.

Cap tall snippets so the code pane scrolls while the header and Copy button stay
in view:

````md
```python Orders {max-height=420px}
...
```
````

Lengths use `px`, `rem`, `em`, `vh` or `dvh`; a bare number means pixels.

## Code variants in tabs

Show alternatives of one snippet - other languages, other libraries - as tabs
instead of stacking them:

````md
:::code-group {max-height=420px}
```python OpenAI
...
```
```python PydanticAI {default}
...
```
```java Spring AI
...
```
:::
````

- Each fence's title becomes its tab label; without a title the language name
  is used. Titles must be unique within a group.
- `{default}` at the end of the info string selects the tab shown first;
  without it the first tab is selected. At most one per group.
- Optional `{max-height=...}` on `:::code-group` caps every tab's code pane
  (an individual fence can still override it with its own `{max-height=...}`).
- Only fenced code blocks (and blank lines) are allowed inside the group.
- Groups are independent: switching one never switches another.
- Without JavaScript and in the RSS feed every variant stays visible, each
  under its title.

## Mermaid diagrams

Use a fenced `mermaid` block directly in an article. The build turns it into a
local SVG, so readers do not need JavaScript to see it.

````md
```mermaid
flowchart LR
  Browser --> Website --> Blog
```
````
