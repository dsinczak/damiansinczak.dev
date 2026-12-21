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

final String MODEL = "gpt-5.6-luna";

String runAgentTurn(OpenAIClient client, List<ChatCompletionMessageParam> messages, String userInput) {
    messages.add(Helpers.userMessage(userInput));
    int scratchpadStart = messages.size(); // <-- mark right after user message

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
            // Idiomatic JDK in-place range removal: clear intermediate tool calls & outputs
            var scratchpad = messages.subList(scratchpadStart, messages.size() - 1);
            int removed = scratchpad.size();
            scratchpad.clear();
            IO.println("\n[scratchpad] cleared " + removed
                    + " intermediate tool messages -> context now " + messages.size() + " messages");
            return message.content().orElse("");
        }

        for (var call : toolCalls) {
            String result = Orders.execute(call);
            messages.add(Helpers.toolMessage(call.asFunction().idOrThrow(), result));
        }
    }

    throw new IllegalStateException("Agent exceeded max iterations");
}

void main() {
    var env = Dotenv.configure().directory("..").load();
    OpenAIClient client = OpenAIOkHttpClient.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .build();

    var context = new ArrayList<ChatCompletionMessageParam>();
    context.add(Helpers.systemMessage("You are a concise order support assistant. Customer ID is CUST-42."));

    for (String question : List.of(
            "Which of my orders is delayed, and what is the exact reason?",
            "And when is my USB-C Dock arriving?")) {
        IO.println("\n>>> USER: " + question);
        String answer = runAgentTurn(client, context, question);
        IO.println("\n<<< AGENT: " + answer);
    }

    Helpers.printContext(context, "Final surviving context");
    Helpers.printSummary(context);
}
