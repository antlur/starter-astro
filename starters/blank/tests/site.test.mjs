import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

test("builds only canonical pages using the installed integration", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "blank-astro-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const pages = ["Home", "Our team", "Off graph"].map((title, i) => ({
    id: String(i), title, pathname: ["/", "/old", "/hidden"][i], slug: String(i),
    blocks: [], layout: null, is_home: i === 0, settings: null, meta: null,
  }));
  const paths = ["/", "/about/team/"];
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    requests.push(url.pathname);
    if (request.method !== "GET" || request.headers.authorization !== "Bearer mock-build-secret"
        || request.headers["x-account-id"] !== "mock-account") return response.writeHead(403).end();
    const path = url.searchParams.get("path");
    const id = String(paths.indexOf(path));
    const data = {
      "/websites": { data: [{ id: "site", app_name: "Sample" }] },
      "/websites/site/routes": paths,
      "/pages": { data: pages },
      "/routes/resolve": { type: "page", meta: { type: "page", id, path }, data: { id } },
    }[url.pathname];
    if (!data) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(data));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const build = () => promisify(execFile)(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", output], {
    env: {
      ...process.env, BACKSTAGE_SOURCE: "api", SITE_INDEXABLE: "false",
      BACKSTAGE_API_URL: "http://127.0.0.1:" + server.address().port,
      BACKSTAGE_API_KEY: "mock-build-secret", BACKSTAGE_ACCOUNT_ID: "mock-account",
    },
  });
  await build();
  assert.deepEqual(requests.sort(), ["/pages", "/routes/resolve", "/routes/resolve", "/websites", "/websites/site/routes"]);
  const html = (await readdir(output, { recursive: true })).filter(file => file.endsWith(".html"));
  assert.deepEqual(html.sort(), ["about/team/index.html", "index.html"]);
  for (const file of html) {
    const body = await readFile(join(output, file), "utf8");
    assert.match(body, file === "index.html" ? /Home/ : /Our team/);
    assert.match(body, /noindex/);
    assert.doesNotMatch(body, /mock-build-secret|mock-account|Off graph/);
  }
  pages[1].blocks.push({ id: "1", type: "custom", fields: {} });
  await assert.rejects(build, /Add a renderer for the assigned layout or blocks at \/about\/team\//);
});
