import { request } from "node:http";
import { describe, expect, it } from "vitest";
import {
  corsHeaderProblems,
  proxiedRequestProblems,
  refusalProblems,
  runtimeFileProblems,
  type StubRequest,
  smokeArgs,
  startStub,
  tokenLeaks,
} from "../scripts/studio-smoke.ts";

const PATH = "/repos/o/r/contents/a%20b?ref=feat%2Fx";

const good: StubRequest = {
  method: "GET",
  url: PATH,
  headers: { host: "host.docker.internal:9000", authorization: "Bearer tok" },
};
const expected = {
  path: PATH,
  token: "tok",
  host: "host.docker.internal:9000",
};

describe("scripts/studio-smoke.ts", () => {
  it("F-412 IO-19: proxiedRequestProblems reports a missing or wrong Authorization, a forwarded Cookie, a wrong Host and a changed path or query (feat%2Fx and a%20b stay encoded)", () => {
    expect(proxiedRequestProblems(good, expected)).toEqual([]);
    expect(proxiedRequestProblems(undefined, expected)).toHaveLength(1);
    const without = { ...good, headers: { host: good.headers.host } };
    expect(proxiedRequestProblems(without, expected).join()).toContain(
      "Authorization",
    );
    const wrong = {
      ...good,
      headers: { ...good.headers, authorization: "Bearer other" },
    };
    expect(proxiedRequestProblems(wrong, expected).join()).toContain(
      "Authorization",
    );
    const cookie = { ...good, headers: { ...good.headers, cookie: "s=1" } };
    expect(proxiedRequestProblems(cookie, expected).join()).toContain("Cookie");
    const host = { ...good, headers: { ...good.headers, host: "x:1" } };
    expect(proxiedRequestProblems(host, expected).join()).toContain("Host");
    const decoded = { ...good, url: "/repos/o/r/contents/a b?ref=feat/x" };
    expect(proxiedRequestProblems(decoded, expected).join()).toContain("path");
    // no token expected: any Authorization is a problem
    expect(
      proxiedRequestProblems(good, { ...expected, token: null }).join(),
    ).toContain("Authorization");
    expect(
      proxiedRequestProblems(without, { ...expected, token: null }),
    ).toEqual([]);
  });

  it("F-412 QA-33 ADR-0115: refusalProblems wants the status and no request at the stub; corsHeaderProblems flags any Access-Control-* header", () => {
    expect(refusalProblems(403, 403, 2, 2)).toEqual([]);
    expect(refusalProblems(200, 403, 2, 2).join()).toContain("403");
    expect(refusalProblems(403, 403, 2, 3).join()).toContain("stub");
    expect(corsHeaderProblems(["content-type", "date"])).toEqual([]);
    expect(
      corsHeaderProblems(["Content-Type", "access-control-allow-origin"]),
    ).toHaveLength(1);
  });

  it("F-412 QA-33: tokenLeaks finds the token in a header or body and names the response", () => {
    const leaks = tokenLeaks("s3cret", [
      { label: "GET /", text: "clean" },
      { label: "GET /github/api/x", text: "x-echo: s3cret" },
      { label: "docker logs", text: "line s3cret line" },
    ]);
    expect(leaks).toHaveLength(2);
    expect(leaks[0]).toContain("GET /github/api/x");
    expect(leaks[1]).toContain("docker logs");
    expect(leaks.join()).not.toContain("s3cret");
    expect(tokenLeaks("s3cret", [{ label: "a", text: "b" }])).toEqual([]);
  });

  it('F-412 IO-19: runtimeFileProblems accepts {"github":{"proxy":"/github/","token":true}} with application/json and rejects a wrong type, status or token flag', () => {
    const body = '{"github":{"proxy":"/github/","token":true}}';
    expect(runtimeFileProblems(200, "application/json", body, true)).toEqual(
      [],
    );
    expect(
      runtimeFileProblems(404, "application/json", body, true),
    ).not.toEqual([]);
    expect(runtimeFileProblems(200, "text/html", body, true)).not.toEqual([]);
    expect(
      runtimeFileProblems(200, "application/json", body, false),
    ).not.toEqual([]);
    expect(
      runtimeFileProblems(200, "application/json", "nope", true),
    ).not.toEqual([]);
  });

  it("F-412: startStub records method, URL and headers of a real request and closes", async () => {
    const stub = await startStub("api");
    await new Promise<void>((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: stub.port,
          path: PATH,
          headers: { "x-probe": "1" },
        },
        (res) => {
          res.resume();
          res.on("end", resolve);
        },
      );
      req.on("error", reject);
      req.end();
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0]?.method).toBe("GET");
    expect(stub.requests[0]?.url).toBe(PATH);
    expect(stub.requests[0]?.headers["x-probe"]).toBe("1");
    await stub.close();
  });

  it("F-412: smokeArgs requires --image", () => {
    expect(smokeArgs(["--image", "nf-builder-studio:ci"])).toEqual({
      image: "nf-builder-studio:ci",
      port: 18080,
    });
    expect(smokeArgs(["--", "--image", "x", "--port", "9999"])).toEqual({
      image: "x",
      port: 9999,
    });
    expect(() => smokeArgs([])).toThrow(/--image/);
  });
});
