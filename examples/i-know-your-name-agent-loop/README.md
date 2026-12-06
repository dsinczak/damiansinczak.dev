# The Agent Loop - I Know Your Name

Runnable examples for the blog post [The Agent Loop - I Know Your Name](https://www.damiansinczak.dev/blog/i-know-your-name-agent-loop/).

Every example builds the same tiny order assistant with one tool (`get_order_status`) and asks it _"Where is my order 12345?"_. The answer comes from the tool, so a correct reply proves the agent loop really ran.

## Examples

| File                              | What it shows                                                  |
| --------------------------------- | -------------------------------------------------------------- |
| `python/order_agent_openai.py`    | OpenAI Agents SDK                                              |
| `python/order_agent_pydantic.py`  | PydanticAI                                                     |
| `python/order_agent_raw.py`       | The agent loop by hand - plain HTTP calls with `httpx`, no SDK |
| `java/OrderAgentSpringAi.java`    | Spring AI                                                      |
| `java/OrderAgentLangChain4j.java` | LangChain4j                                                    |
| `java/OrderAgentRaw.java`         | The agent loop by hand - JDK `HttpClient` and Jackson, no SDK  |

## Requirements

- An [OpenAI API key](https://platform.openai.com/api-keys) (the examples use the `gpt-5.6-luna` model)
- Python examples: [uv](https://docs.astral.sh/uv/) - it installs Python 3.14 and all dependencies for you
- Java examples: [JBang](https://www.jbang.dev/) - it downloads a JDK 25+ if you don't have one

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
uv run order_agent_openai.py
uv run order_agent_pydantic.py
uv run order_agent_raw.py
```

Java (run from the `java` folder, as the scripts read `../.env` relative to it):

```bash
cd java
jbang OrderAgentSpringAi.java
jbang OrderAgentLangChain4j.java
jbang OrderAgentRaw.java
```

Each example should print something like:

```
Order 12345 has shipped and is expected to arrive tomorrow.
```

The raw examples also print each tool call the model requests, so you can watch the loop in action.
