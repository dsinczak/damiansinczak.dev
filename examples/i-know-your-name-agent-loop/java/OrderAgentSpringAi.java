///usr/bin/env jbang "$0" "$@" ; exit $?
//JAVA 25+
//DEPS org.springframework.ai:spring-ai-bom:2.1.0@pom
//DEPS org.springframework.ai:spring-ai-openai
//DEPS org.springframework.ai:spring-ai-client-chat
//DEPS com.fasterxml.jackson.core:jackson-annotations:2.21
//DEPS tools.jackson.core:jackson-core:3.1.8
//DEPS io.github.cdimascio:dotenv-java:3.2.0

import io.github.cdimascio.dotenv.Dotenv;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.tool.annotation.Tool;

class OrderTools {

    @Tool(description = "Returns the delivery status of an order")
    String getOrderStatus(String orderId) {
        return "Order " + orderId + ": shipped, arrives tomorrow";
    }
}

void main() {
    var env = Dotenv.configure().directory("..").load();

    var chatModel = OpenAiChatModel.builder()
            .options(OpenAiChatOptions.builder()
                    .apiKey(env.get("OPENAI_API_KEY"))
                    .model("gpt-5.6-luna")
                    .reasoningEffort("none")
                    .build())
            .build();

    ChatClient chatClient = ChatClient.builder(chatModel)
            .defaultTools(new OrderTools())
            .build();

    String answer = chatClient.prompt()
            .user("Where is my order 12345?")
            .call()
            .content();

    IO.println(answer);
}
