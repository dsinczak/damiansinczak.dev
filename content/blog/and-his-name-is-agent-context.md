---
title: And his name is... agent context
description: "Your agent knows nothing then everything and then too much. Let’s explore context, compaction, and the art of forgetting."
publishedAt: 2026-12-16
draft: false
---

This is another post in my series on "calling demons by their names" (you can find the beginning of the series here: [The Agent Loop - I Know Your Name](i-know-your-name-agent-loop.md)). This time, we will grapple with the most powerful of them all: agent context (or at least in my opinion), so, quite early on in the series as a whole, we’ll deal with the final boss. However, without understanding what "context" truly is, the control we have over it, and the possibilities it opens up, none of the subsequent concepts related to agents will make sense. I invite you to read on - I hope that, by the end, your understanding of the fundamentals of agents will be complete.

![I Am Complete](./and-his-name-is-agent-context/i-am-complete.gif)

To put it somewhat crudely, an agent, in its simplest form, manages an ever-growing collection of messages (alongside its tool definitions) - including the system prompt, user input, LLM responses, and tool calls with their results - shuttled back and forth to the LLM provider within the agent's operational loop. On the other end, the provider flattens the whole request - using its own proprietary format (e.g. Harmony) - into a single sequence of tokens, which then undergoes inference. The agent receives the result and takes action based on both the content of that response and its own internal programming. And before the experts pounce on me - yes, this entire simplification is full of omissions and oversimplifications, but it serves to build a mental model that is easy to grasp and can later be expanded upon with further layers of abstraction.

```mermaid
---
config:
  layout: elk
---
flowchart LR
    subgraph Agent["Agent (operational loop)"]
        Act["<b>Agent logic & actions</b><br/>act on response & logic<br/>(run tools or finish)"]
        Context["<b>Growing messages (+ tools)</b><br/>system prompt · user input<br/>LLM responses<br/>tool calls & results"]
        Act -->|append| Context
    end

    subgraph Provider["LLM provider"]
        Format["<b>Proprietary format</b><br/>flatten into token sequence<br/>(e.g. Harmony)"]
        Inference["<b>Inference</b><br/>generate next response"]
        Format --> Inference
    end

    Context -->|request| Format
    Inference -->|response| Act

    style Agent fill:transparent,stroke:#8b949e,color:#8b949e
    style Provider fill:transparent,stroke:#8b949e,color:#8b949e
```

:::aside Paweł will tell you more about tokens
If you are interested in what happens on the provider’s side—how tokenization, embeddings, and the rest of that "black magic" (which I prefer to keep inside a "black box" and treat as such) actually work—I recommend checking out a series of articles by my colleague Paweł Włodarski. He dives deep into the complexities—confronting and demystifying the "demons" at a much lower level of hell—and you can start here:

- [Part 1: Tokenization](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-1-tokenization-from-token-wlodarski-j1vbf/)
- [Part 2: Token Embeddings](https://www.linkedin.com/pulse/ai-literacy-beginners-like-me-2-token-embeddings-rise-pawel-wlodarski-nxxpf/)

This read certainly dispels some illusions—suggesting that what awaits us on the other side isn’t a sentient Skynet (or, if it is, we have until 2029 to defend ourselves, according to the *Terminator 2* timeline), but rather an incredibly complex, industrial-scale deep neural network (just to be safe, though, don’t go mentioning where John Connor is).
:::

## 