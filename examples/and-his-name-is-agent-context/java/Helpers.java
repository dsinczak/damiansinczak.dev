import com.openai.models.chat.completions.ChatCompletion;
import com.openai.models.chat.completions.ChatCompletionAssistantMessageParam;
import com.openai.models.chat.completions.ChatCompletionMessage;
import com.openai.models.chat.completions.ChatCompletionMessageParam;
import com.openai.models.chat.completions.ChatCompletionSystemMessageParam;
import com.openai.models.chat.completions.ChatCompletionToolMessageParam;
import com.openai.models.chat.completions.ChatCompletionUserMessageParam;
import java.util.List;
import java.util.stream.Collectors;

public final class Helpers {

    private static int callCounter = 0;
    private static long totalPromptTokens = 0;

    private Helpers() {}

    // --- Concise factories for strongly-typed OpenAI message union ---

    public static ChatCompletionMessageParam systemMessage(String content) {
        return ChatCompletionMessageParam.ofSystem(
                ChatCompletionSystemMessageParam.builder().content(content).build());
    }

    public static ChatCompletionMessageParam userMessage(String content) {
        return ChatCompletionMessageParam.ofUser(
                ChatCompletionUserMessageParam.builder().content(content).build());
    }

    public static ChatCompletionMessageParam assistantMessage(String content) {
        return ChatCompletionMessageParam.ofAssistant(
                ChatCompletionAssistantMessageParam.builder().content(content).build());
    }

    public static ChatCompletionMessageParam assistantMessage(ChatCompletionMessage message) {
        return ChatCompletionMessageParam.ofAssistant(message.toParam());
    }

    public static ChatCompletionMessageParam toolMessage(String toolCallId, String content) {
        return ChatCompletionMessageParam.ofTool(
                ChatCompletionToolMessageParam.builder()
                        .toolCallId(toolCallId)
                        .content(content)
                        .build());
    }

    // --- X-ray logging & token accounting ---

    private static String preview(String text) {
        String singleLine = text.replace("\n", "\\n");
        return singleLine.length() > 90 ? singleLine.substring(0, 90) + "..." : singleLine;
    }

    public static String describeMessage(ChatCompletionMessageParam msg) {
        if (msg.isSystem()) {
            String text = msg.asSystem().content().flatMap(c -> c.text()).orElse("");
            return "system: '" + preview(text) + "'";
        }
        if (msg.isUser()) {
            String text = msg.asUser().content().flatMap(c -> c.text()).orElse("");
            return "user: '" + preview(text) + "'";
        }
        if (msg.isAssistant()) {
            var asst = msg.asAssistant();
            var calls = asst.toolCalls().orElse(List.of());
            if (!calls.isEmpty()) {
                String names = calls.stream()
                        .map(c -> c.asFunction().functionOrThrow().nameOrThrow())
                        .collect(Collectors.joining(", "));
                return "assistant -> tool_calls([" + names + "])";
            }
            String text = asst.content().flatMap(c -> c.text()).orElse("");
            return "assistant: '" + preview(text) + "'";
        }
        if (msg.isTool()) {
            var tool = msg.asTool();
            String id = tool.toolCallId().orElse("");
            String shortId = id.length() > 6 ? id.substring(id.length() - 6) : id;
            String text = tool.content().flatMap(c -> c.text()).orElse("");
            return "tool(" + shortId + ") -> " + preview(text);
        }
        return msg.toString();
    }

    public static void printContext(List<ChatCompletionMessageParam> messages, String header) {
        IO.println("\n=== " + header + " (" + messages.size() + " messages) ===");
        for (int i = 0; i < messages.size(); i++) {
            IO.println("  [" + i + "] " + describeMessage(messages.get(i)));
        }
    }

    public static void logCall(List<ChatCompletionMessageParam> messages, ChatCompletion response) {
        callCounter++;
        var usage = response.usage().orElseThrow();
        long promptTokens = usage.promptTokensOrThrow();
        long completionTokens = usage.completionTokensOrThrow();
        long cachedTokens = usage.promptTokensDetails()
                .flatMap(d -> d.cachedTokens())
                .orElse(0L);
        totalPromptTokens += promptTokens;

        IO.println("\n=== LLM Call #" + callCounter + " | sending " + messages.size() + " messages | "
                + "prompt_tokens=" + promptTokens + " (cached=" + cachedTokens + "), "
                + "completion_tokens=" + completionTokens + " ===");
        for (int i = 0; i < messages.size(); i++) {
            IO.println("  [" + i + "] " + describeMessage(messages.get(i)));
        }
    }

    public static void printSummary(List<ChatCompletionMessageParam> messages) {
        IO.println("\n--- Summary: final list has " + messages.size() + " messages, "
                + "and across " + callCounter + " calls we shipped " + totalPromptTokens + " prompt tokens total. ---");
    }
}
