///usr/bin/env jbang "$0" "$@" ; exit $?
//JAVA 25+
//DEPS com.openai:openai-java:5.10.0
//DEPS io.github.cdimascio:dotenv-java:3.2.0
//DEPS org.slf4j:slf4j-nop:2.0.17
//SOURCES Orders.java Helpers.java

import com.openai.client.OpenAIClient;
import com.openai.client.okhttp.OpenAIOkHttpClient;
import com.openai.models.ReasoningEffort;
import com.openai.models.chat.completions.ChatCompletionCreateParams;
import com.openai.models.chat.completions.ChatCompletionMessageParam;
import io.github.cdimascio.dotenv.Dotenv;
import java.util.ArrayList;
import java.util.List;

class OrderAgent {
    private static final String MODEL = "gpt-5.6-luna";
    private static final String COMPACT_PROMPT = """
            Do not call any tools. Summarize the conversation so far into concise bullet points \
            so another assistant turn can continue seamlessly. Preserve all concrete facts discovered: \
            order IDs, items, statuses, carriers/AWBs, delivery dates/locations, and exact hold reasons. \
            Drop raw warehouse scan chatter.""";

    private final OpenAIClient client;
    private final List<ChatCompletionMessageParam> messages = new ArrayList<>();

    OrderAgent(OpenAIClient client, String systemPrompt) {
        this.client = client;
        this.messages.add(Helpers.systemMessage(systemPrompt));
    }

    List<ChatCompletionMessageParam> messages() {
        return messages;
    }

    void compact() {
        int beforeCount = messages.size();
        var compactRequest = new ArrayList<>(messages);
        compactRequest.add(Helpers.userMessage(COMPACT_PROMPT));

        // Keep `tools` + `parallelToolCalls` identical to `ask()` so prefix KV-cache stays hot!
        var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                .model(MODEL)
                .messages(compactRequest)
                .parallelToolCalls(false)
                .reasoningEffort(ReasoningEffort.NONE)
                .build();

        var response = client.chat().completions().create(params);
        Helpers.logCall(compactRequest, response);

        String summary = response.choicesOrThrow().getFirst().messageOrThrow().content().orElse("");

        // Keep system prompt at [0]; replace history [1..) with a single summary message
        messages.subList(1, messages.size()).clear();
        messages.add(Helpers.assistantMessage("[Compacted context summary]\n" + summary));

        IO.println("\n[compact] " + beforeCount + " messages -> " + messages.size() + " messages:\n" + summary);
    }

    String ask(String userInput) {
        messages.add(Helpers.userMessage(userInput));

        for (int step = 0; step < 10; step++) {
            var params = Orders.registerTools(ChatCompletionCreateParams.builder())
                    .model(MODEL)
                    .messages(messages)
                    .parallelToolCalls(false)
                    .reasoningEffort(ReasoningEffort.NONE)
                    .build();

            var response = client.chat().completions().create(params);
            Helpers.logCall(messages, response);

            var message = response.choicesOrThrow().getFirst().messageOrThrow();
            messages.add(Helpers.assistantMessage(message));

            var toolCalls = message.toolCalls().orElse(List.of());
            if (toolCalls.isEmpty()) {
                return message.content().orElse("");
            }

            for (var call : toolCalls) {
                String result = Orders.execute(call);
                messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
            }
        }

        throw new IllegalStateException("Agent exceeded max iterations");
    }
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    var agent = new OrderAgent(
            client,
            "You are a concise order support assistant. Customer ID is CUST-42. "
                    + "Always look up order details with tools directly without asking confirmation.");

    for (String q : List.of(
            "Which of my orders is delayed, and what is the exact reason?",
            "When is my USB-C Dock arriving?",
            "Where was my Mechanical Keyboard left when it was delivered?")) {
        IO.println("\n>>> USER: " + q);
        IO.println("\n<<< AGENT: " + agent.ask(q));
    }

    IO.println("\n>>> MANUAL /compact TRIGGERED <<<");
    agent.compact();

    String followup = "Write a 3-bullet update for my manager covering: "
            + "(1) the delayed monitor's order ID, AWB, and blocker, "
            + "(2) when the USB-C dock arrives, and "
            + "(3) where the keyboard was delivered.";
    IO.println("\n>>> USER (post-compaction): " + followup);
    IO.println("\n<<< AGENT: " + agent.ask(followup));

    Helpers.printContext(agent.messages(), "Final context after compaction + follow-up");
    Helpers.printSummary(agent.messages());
}

// --- Bonus finding: Default Java ships 13%–18% fewer prompt tokens than default Python ---
//
// Live OpenAI `prompt_tokens` telemetry on the exact same agent, data, and questions:
//   - Call #1 baseline:   266 tokens (Python)  vs    219 tokens (Java 25)  [-18%]
//   - Step 01 total:    5,118 tokens (Python)  vs  4,353 tokens (Java 25)  [-15%]
//   - Step 02 total:    3,941 tokens (Python)  vs  3,359 tokens (Java 25)  [-15%]
//   - Step 04 total:   13,233 tokens (Python)  vs 11,518 tokens (Java 25)  [-13%]
//
// Two concrete defaults explain the entire gap:
//   1. Tool schema generation (-47 tokens on EVERY call):
//      Python's `openai.pydantic_function_tool(BaseModel)` copies the class docstring into
//      both `function.description` and `parameters.description` (sending every docstring
//      twice!) and emits redundant `"title"` keys on every property. Java's `openai-java`
//      uses `victools/jsonschema-generator`, producing a lean schema with zero duplicated
//      descriptions and zero `"title"` noise.
//   2. Tool output JSON formatting (~120 fewer tokens per detailed order payload):
//      Python's `json.dumps(obj)` defaults to `separators=(", ", ": ")`, adding whitespace
//      after every comma and colon. Jackson's `ObjectMapper.writeValueAsString(obj)` emits
//      compact JSON (`{"orderId":"ORD-102",...}`) out of the box.
//
// Despite Java's reputation for source-code verbosity, on the wire to the LLM default Java
// is ~15% leaner (and cheaper) than default Python.
