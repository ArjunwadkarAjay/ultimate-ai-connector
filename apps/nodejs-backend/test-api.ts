async function testChat() {
  console.log("--- Testing Standard Chat ---");
  try {
    const response = await fetch('http://localhost:3000/api/v1/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        message: "Hello! Which model are you?",
        maxTokens: 500
      })
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log("Response:", JSON.stringify(data, null, 2));
  } catch (error) {
    console.error("Test failed:", error instanceof Error ? error.message : error);
  }
}

async function testStreamingChat() {
  console.log("\n--- Testing Streaming Chat ---");
  try {
    const response = await fetch('http://localhost:3000/api/v1/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        message: "Write a detailed explanation of how a large language model works and its key components.",
        maxTokens: 1000
      })
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();

    process.stdout.write("Assistant: ");

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split('\n');

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const dataStr = line.slice(6).trim();
          if (dataStr === '[DONE]') break;

          try {
            const data = JSON.parse(dataStr);
            if (data.content) {
              process.stdout.write(data.content);
            }
          } catch (e) {
            // Likely metadata or partial chunk, skip
          }
        }
      }
    }
    console.log("\n[Stream Complete]");
  } catch (error) {
    console.error("Streaming test failed:", error instanceof Error ? error.message : error);
  }
}

async function runTests() {
  await testChat();
  await testStreamingChat();
}

runTests();
