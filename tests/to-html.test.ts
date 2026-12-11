import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { POST } from "../app/api/toHtml/route";

async function postWithOpenAIError(
  t: { after(fn: () => void | Promise<void>): void },
  status: number,
  error: string | { message: string }
) {
  const server = createServer((request, response) => {
    request.resume();
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error }));
  });
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  const env = process.env;
  process.env = {
    ...env,
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
  };
  t.after(() => {
    process.env = env;
  });

  return POST(
    new Request("http://localhost/api/toHtml", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: "data:image/png;base64,AA==" }),
    })
  );
}

test("returns a JSON error when OpenAI rejects the image", async (t) => {
  const response = await postWithOpenAIError(t, 400, { message: "Invalid image" });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: { message: "Invalid image" },
  });
});

test("handles a string error returned by OpenAI", async (t) => {
  const response = await postWithOpenAIError(t, 400, "Invalid image");
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: { message: "Invalid image" },
  });
});

test("does not forward upstream authentication details", async (t) => {
  const response = await postWithOpenAIError(t, 401, {
    message: "Incorrect API key provided: test-key",
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    error: { message: "OpenAI rejected the server's credentials or permissions." },
  });
});
