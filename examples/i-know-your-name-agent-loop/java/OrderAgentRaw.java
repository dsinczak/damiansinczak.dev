///usr/bin/env jbang "$0" "$@" ; exit $?
//JAVA 25+
//DEPS tools.jackson.core:jackson-databind:3.1.8
//DEPS io.github.cdimascio:dotenv-java:3.2.0

import io.github.cdimascio.dotenv.Dotenv;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

String getOrderStatus(String orderId) {
    return "Order " + orderId + ": shipped, arrives tomorrow";
}

final Map<String, Function<JsonNode, String>> TOOLS = Map.of(
        "get_order_status", args -> getOrderStatus(args.get("order_id").asString()));

final String TOOL_DEFINITIONS = """
        [{
          "type": "function",
          "function": {
            "name": "get_order_status",
            "description": "Returns the delivery status of an order",
            "parameters": {
              "type": "object",
              "properties": { "order_id": { "type": "string" } },
              "required": ["order_id"]
            }
          }
        }]
        """;

void main() throws Exception {
    var env = Dotenv.configure().directory("..").load();
    var http = HttpClient.newHttpClient();
    var json = new ObjectMapper();

    ArrayNode messages = json.createArrayNode();
    messages.addObject().put("role", "user").put("content", "Where is my order 12345?");

    JsonNode message = null;
    for (int turn = 0; turn < 10; turn++) {
        ObjectNode body = json.createObjectNode()
                .put("model", "gpt-5.6-luna")
                .put("reasoning_effort", "none"); // gpt-5.6 rejects tools with reasoning on this endpoint
        body.set("messages", messages); // the whole conversation, every single time
        body.set("tools", json.readTree(TOOL_DEFINITIONS));

        var request = HttpRequest.newBuilder(URI.create("https://api.openai.com/v1/chat/completions"))
                .header("Authorization", "Bearer " + env.get("OPENAI_API_KEY"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IllegalStateException(response.body());
        }

        message = json.readTree(response.body()).at("/choices/0/message");
        messages.add(message);

        if (!message.has("tool_calls")) {
            break;
        }

        for (JsonNode call : message.get("tool_calls")) {
            String name = call.at("/function/name").asString();
            JsonNode args = json.readTree(call.at("/function/arguments").asString());
            IO.println("-> LLM asks for " + name + "(" + args + ")");

            String result = TOOLS.get(name).apply(args);
            IO.println("<- tool returns '" + result + "'");

            messages.addObject()
                    .put("role", "tool")
                    .put("tool_call_id", call.get("id").asString())
                    .put("content", result);
        }
    }

    IO.println(message.get("content").asString());
}
