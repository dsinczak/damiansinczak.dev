import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

describe("aside blocks", () => {
  it("renders a titled aside with nested markdown", () => {
    const html = renderMarkdown("Before\n\n:::aside Case study\nFirst **bold**\n\nSecond\n:::\n\nAfter");

    expect(html).toContain('<aside class="post-aside"><p class="post-aside__title">Case study</p>');
    expect(html).toContain("<p>First <strong>bold</strong></p>");
    expect(html).toContain("<p>Second</p>\n</aside>");
    expect(html).toContain("<p>After</p>");
  });

  it("renders an aside without a title", () => {
    expect(renderMarkdown(":::aside\nText\n:::")).toBe('<aside class="post-aside"><p>Text</p>\n</aside>\n');
  });

  it("escapes the title", () => {
    expect(renderMarkdown(":::aside <b>x</b>\nText\n:::")).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("code groups", () => {
  const group = (body: string) => renderMarkdown(`:::code-group\n${body}\n:::`);

  it("wraps titled fences and keeps every variant in the HTML", () => {
    const html = group("```python OpenAI\na = 1\n```\n\n```java Spring AI\nint a = 1;\n```");

    expect(html).toContain('<div class="code-group" data-code-group data-default-tab="0">');
    expect(html).toContain('data-tab-title="OpenAI"');
    expect(html).toContain('data-tab-title="Spring AI"');
    expect(html).toContain('<span class="code-block__title">Spring AI</span>');
    expect(html).toContain('class="hljs language-java"');
  });

  it("uses the {default} marker and strips it from the title", () => {
    const html = group("```python OpenAI\na\n```\n```python PydanticAI {default}\nb\n```");

    expect(html).toContain('data-default-tab="1"');
    expect(html).toContain('data-tab-title="PydanticAI"');
    expect(html).not.toContain("{default}");
  });

  it("falls back to the language label as title", () => {
    expect(group("```ts\na\n```\n```sh\nb\n```")).toContain('data-tab-title="TypeScript"');
  });

  it("rejects prose, duplicate titles and several defaults", () => {
    expect(() => group("Some text\n```ts\na\n```")).toThrow(/only fenced code blocks/);
    expect(() => group("```ts\na\n```\n```ts\nb\n```")).toThrow(/two tabs titled "TypeScript"/);
    expect(() => group("```ts A {default}\na\n```\n```ts B {default}\nb\n```")).toThrow(/2 tabs as \{default\}/);
  });

  it("leaves a plain fence untouched", () => {
    expect(renderMarkdown("```ts\na\n```")).not.toContain("code-block__title");
  });

  it("hides line numbers from assistive technology", () => {
    expect(renderMarkdown("```ts\na\n```")).toContain('<pre class="code-block__numbers" aria-hidden="true">');
  });

  it("applies max-height to a standalone code block and normalizes bare numbers to px", () => {
    expect(renderMarkdown("```python Orders {max-height=420px}\na = 1\n```"))
      .toContain('<div class="code-block__body" style="max-height:420px">');
    expect(renderMarkdown("```python {max-height=360}\na = 1\n```"))
      .toContain('<div class="code-block__body" style="max-height:360px">');
    expect(renderMarkdown("``` {max-height=24rem}\na = 1\n```"))
      .toContain('data-language="text" data-tab-title="Text"');
  });

  it("applies group max-height to every pane while letting a fence override it", () => {
    const html = renderMarkdown(
      ":::code-group {max-height=420px}\n```python Python\na = 1\n```\n```java Java {default max-height=280px}\nint a = 1;\n```\n:::"
    );

    expect(html).toContain('data-default-tab="1"');
    expect(html).toContain('data-tab-title="Python"');
    expect(html).toContain('data-tab-title="Java"');
    expect(html).toContain('<div class="code-block__body" style="max-height:420px">');
    expect(html).toContain('<div class="code-block__body" style="max-height:280px">');
  });

  it("rejects invalid max-height values and unknown code attributes", () => {
    expect(() => renderMarkdown("```ts {max-height=50%}\na\n```")).toThrow(/Invalid code max-height/);
    expect(() => renderMarkdown("```ts {max-height=0}\na\n```")).toThrow(/Invalid code max-height/);
    expect(() => renderMarkdown("```ts {height=200px}\na\n```")).toThrow(/Unknown code block attribute/);
    expect(() => renderMarkdown(":::code-group max-height=400px\n```ts\na\n```\n:::"))
      .toThrow(/Invalid :::code-group header/);
    expect(() => renderMarkdown(":::code-group {default}\n```ts\na\n```\n:::"))
      .toThrow(/Unknown :::code-group attribute/);
  });
});
