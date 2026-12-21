# And his name is... agent context

Runnable examples for the blog post [And his name is... agent context](https://www.damiansinczak.dev/blog/and-his-name-is-agent-context/).

Every example runs the same order support assistant for customer `CUST-42` against a fake warehouse/carrier system (`ListCustomerOrders` and `GetOrderHistory`) intentionally padded with scan chatter. Each step manipulates the `messages` list differently and logs every LLM call (`messages` count, `prompt_tokens`, `cached` prefix tokens, and total tokens shipped) so you can watch context accumulate, shed scratchpad noise, rewind, and compact in real time.

## Examples

| Python                                   | Java                                      | What it shows                                                                                     |
| ---------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `python/01_accumulating_context.py`      | `java/Step01AccumulatingContext.java`     | Baseline append-only loop - the full `messages` list grows on every tool call and turn            |
| `python/02_ephemeral_tool_scratchpad.py` | `java/Step02EphemeralToolScratchpad.java` | Ephemeral tool scratchpad - drops intermediate tool calls and raw JSON once a turn has its answer |
| `python/03_checkpoint_rewind.py`         | `java/Step03CheckpointRewind.java`        | Checkpoints and rewind - bookmarks list offsets to branch and erase noisy tangents cleanly        |
| `python/04_compaction.py`                | `java/Step04Compaction.java`              | Cache-safe compaction (`/compact`) - summarizes history into one message without busting KV cache |
| `python/orders.py`, `python/helpers.py`  | `java/Orders.java`, `java/Helpers.java`   | Shared fake order dataset, typed tool definitions, and per-call token/context logging             |

## Requirements

- An [OpenAI API key](https://platform.openai.com/api-keys) (the examples use the `gpt-5.6-luna` model)
- Python examples: [uv](https://docs.astral.sh/uv/) - reads the inline script metadata and installs Python 3.14+ and dependencies automatically
- Java examples: [JBang](https://www.jbang.dev/) - downloads a JDK 25+ and dependencies automatically if you don't have them

## Setup

Copy the sample environment file and put your API key in it:

```bash
cp .env.sample .env
```

`.env` is shared by both languages and is ignored by git.

## Running

Python:

```bash
cd python
uv run 01_accumulating_context.py
uv run 02_ephemeral_tool_scratchpad.py
uv run 03_checkpoint_rewind.py
uv run 04_compaction.py
```

Java (run from the `java` folder, as the scripts read `../.env` and sibling source files relative to it):

```bash
cd java
jbang Step01AccumulatingContext.java
jbang Step02EphemeralToolScratchpad.java
jbang Step03CheckpointRewind.java
jbang Step04Compaction.java
```

Each script prints every outbound LLM request, the current contents of the `messages` list, token usage (`prompt_tokens` and `cached` prefix tokens), and a final summary of surviving messages versus total prompt tokens sent across the session.
