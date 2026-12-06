///usr/bin/env jbang "$0" "$@" ; exit $?
//JAVA 25+
//DEPS dev.langchain4j:langchain4j:1.24.1
//DEPS dev.langchain4j:langchain4j-open-ai:1.24.1
//DEPS io.github.cdimascio:dotenv-java:3.2.0

import dev.langchain4j.agent.tool.Tool;
import dev.langchain4j.model.openai.OpenAiChatModel;
import dev.langchain4j.service.AiServices;
import io.github.cdimascio.dotenv.Dotenv;

class OrderTools {

    @Tool("Returns the delivery status of an order")
    String getOrderStatus(String orderId) {
        return "Order " + orderId + ": shipped, arrives tomorrow";
    }
}

interface Assistant {
    String chat(String userMessage);
}

void main() {
    var env = Dotenv.configure().directory("..").load();

    var model = OpenAiChatModel.builder()
            .apiKey(env.get("OPENAI_API_KEY"))
            .modelName("gpt-5.6-luna")
            .reasoningEffort("none")
            .build();

    Assistant assistant = AiServices.builder(Assistant.class)
            .chatModel(model)
            .tools(new OrderTools())
            .build();

    String answer = assistant.chat("Where is my order 12345?");

    IO.println(answer);
}
