import { test } from "node:test";
import assert from "node:assert/strict";
import { addressIn, explain, readAnswer } from "../../mods/pokemon-agents/cloud-rules.js";

test("the sync file's address: written any way curl reads it", () => {
  for (const line of ['url = "https://db.example.com/pokemon/game"', "url=https://db.example.com/pokemon/game", "  --url https://db.example.com/pokemon/game", "url: https://db.example.com/pokemon/game"]) {
    assert.equal(addressIn(`# mine\n${line}\nuser = "ash:pika"\n`), "https://db.example.com/pokemon/game", line);
  }
  assert.equal(addressIn("url = http://localhost:5984/pokemon/game"), "http://localhost:5984/pokemon/game");
});

test("a password never travels unencrypted, nor to a second address", () => {
  const bad = {
    "http://db.example.com/pokemon/game": /https/, "http://localhost.evil.com/a/b": /https/, "ftp://db.example.com/a/b": /https/,
    "file:///etc/passwd": /https/, "https://ash:pika@db.example.com/a/b": /own line/, "https://db.example.com/": /database/, "db.example.com/a/b": /valid|https/,
  };
  for (const [url, why] of Object.entries(bad)) assert.throws(() => addressIn(`url = "${url}"`), why, url);
  assert.throws(() => addressIn('url = "https://a.com/a/b"\nurl = "http://b.com/a/b"'), /one line/);
  assert.throws(() => addressIn('user = "ash:pika"'), /one line/);
  assert.throws(() => addressIn("# url = https://a.com/a/b"), /one line/);
});

test("only what was checked reaches curl: a line it would read differently stops everything", () => {
  const good = 'url = "https://db.example.com/a/b"\nuser = "ash:pi\\"ka #1"\n\n  # old one: url = http://old/a/b\n';
  assert.equal(addressIn(good), "https://db.example.com/a/b");
  assert.equal(addressIn(good.replaceAll("\n", "\r\n")), "https://db.example.com/a/b");
  for (const line of ["url = http://old.example.com/a/b # old server", 'url = "http://old/a/b" x', "next", "location-trusted", "-L", "--url=http://old/a/b z", "proxy = http://old", "insecure", "url-query = x", "-u ash:pika", "\u00a0url = http://old/a/b"]) {
    assert.throws(() => addressIn(`${good}${line}\n`), (e) => !/pika|old/.test(e.message), line);
  }
});

test("errors never repeat the address or the password", () => {
  for (const line of ["https://ash:pika@db.example.com/a/b", "http://ash:pika@db.example.com/a/b", "nonsense:pika"]) {
    assert.throws(() => addressIn(`url = "${line}"`), (e) => !/pika/.test(e.message));
  }
});

test("the server's answer: body and status apart, whatever the body is", () => {
  assert.deepEqual(readAnswer('{"_rev":"1-a"}\n\n200'), { status: 200, body: { _rev: "1-a" } });
  assert.deepEqual(readAnswer("<html>502</html>\n502"), { status: 502, body: null });
  assert.deepEqual(readAnswer(""), { status: 0, body: null });
  assert.match(explain(401), /password/);
  assert.match(explain(404, { error: "not_found", reason: "Database does not exist." }), /database/);
  assert.match(explain(0), /nothing/);
});
