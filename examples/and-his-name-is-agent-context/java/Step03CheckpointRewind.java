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

record Checkpoint(String label, int messageIndex) {}

class OrderAgent {
    private static final String MODEL = "gpt-5.6-luna";

    private final OpenAIClient client;
    private final List<ChatCompletionMessageParam> messages = new ArrayList<>();
    private final List<Checkpoint> checkpoints = new ArrayList<>();

    OrderAgent(OpenAIClient client, String systemPrompt) {
        this.client = client;
        this.messages.add(Helpers.systemMessage(systemPrompt));
    }

    List<ChatCompletionMessageParam> messages() {
        return messages;
    }

    List<Checkpoint> checkpoints() {
        return List.copyOf(checkpoints);
    }

    int saveCheckpoint(String label) {
        int cpId = checkpoints.size();
        checkpoints.add(new Checkpoint(label, messages.size()));
        IO.println("\n[checkpoint #" + cpId + " saved] '" + label + "' -> message index " + messages.size());
        return cpId;
    }

    void rewind(int cpId) {
        Checkpoint cp = checkpoints.get(cpId);
        int dropped = messages.size() - cp.messageIndex();
        messages.subList(cp.messageIndex(), messages.size()).clear(); // <-- truncate context tail
        checkpoints.subList(cpId + 1, checkpoints.size()).clear();    // <-- drop future checkpoints
        IO.println("\n[rewind -> checkpoint #" + cpId + " '" + cp.label() + "'] dropped "
                + dropped + " messages; context now " + messages.size() + " messages");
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

    var agent = new OrderAgent(client, "You are a concise order support assistant. Customer ID is CUST-42.");
    agent.saveCheckpoint("initial");

    // 1. Diagnose the delayed order, then bookmark that clean state
    String q1 = "Which of my orders is delayed, and what is the exact reason?";
    IO.println("\n>>> USER: " + q1);
    IO.println("\n<<< AGENT: " + agent.ask(q1));
    int cpAfterDelay = agent.saveCheckpoint("after_delay_check");

    // 2. Go down a noisy tangent inspecting two delivered orders
    String q2 = "Inspect the full history of ORD-101 and ORD-104 and tell me how each was delivered.";
    IO.println("\n>>> USER (noisy tangent): " + q2);
    IO.println("\n<<< AGENT: " + agent.ask(q2));
    agent.saveCheckpoint("after_delivered_tangent");
    IO.println("Active checkpoints before rewind: " + agent.checkpoints());

    // 3. Rewind back to `cpAfterDelay` -> prove the tangent vanished from memory
    agent.rewind(cpAfterDelay);
    IO.println("Active checkpoints after rewind:  " + agent.checkpoints());

    String q3 = "Which orders have we already inspected in detail in this conversation?";
    IO.println("\n>>> USER (branch B from checkpoint #" + cpAfterDelay + "): " + q3);
    IO.println("\n<<< AGENT: " + agent.ask(q3));

    // 4. Rewind to the same checkpoint again and take the real follow-up branch
    agent.rewind(cpAfterDelay);
    String q4 = "And when is my USB-C Dock arriving?";
    IO.println("\n>>> USER (branch C from checkpoint #" + cpAfterDelay + "): " + q4);
    IO.println("\n<<< AGENT: " + agent.ask(q4));

    Helpers.printContext(agent.messages(), "Final context after branched turn");
    Helpers.printSummary(agent.messages());
}
