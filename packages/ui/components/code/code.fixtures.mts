// Code fixtures as typed values; code.fixtures.json is generated from this file (npm run build:contracts).
import { trustedHtml } from "../../util.mts";
import type { TrustedHtml } from "../../util.mts";
import type { Code } from "./code.contract.mts";

export const fixtures = [
  {
    name: "plain-text-single-line",
    data: {
      type: "code",
      language: "plaintext",
      source: "GET /events?limit=2&cursor=sample_2",
    },
  },
  {
    name: "shell-long-line",
    data: {
      type: "code",
      language: "bash",
      source: "curl --silent --show-error --get --data-urlencode \"cursor=sample_2\" --data-urlencode \"order=newest\" --data-urlencode \"include=metadata\" /events",
    },
  },
  {
    name: "json-multi-line",
    data: {
      type: "code",
      language: "json",
      source: "{\n  \"events\": [\"evt_01\", \"evt_02\"],\n  \"next_cursor\": \"sample_2\"\n}",
    },
  },
  {
    name: "typescript",
    data: {
      type: "code",
      language: "typescript",
      source: "export async function load(url: string, limit = 2): Promise<string[]> {\n  const res = await fetch(`${url}?limit=${limit}`);\n  return (await res.json()) as string[];\n}",
    },
  },
  {
    name: "typescript-highlighted",
    data: {
      type: "code",
      language: "typescript",
      source: "import type { Handler } from \"./types\";\n\ninterface Event<T extends object = {}> { id: string; payload: T }\n\nexport async function load<T extends object>(url: string, limit = 2): Promise<Event<T>[]> {\n  // Escape check: <b>bold</b> && \"quotes\" & 'apostrophes' → é\n  const res = await fetch(`${url}?limit=${limit}&cursor=sample_2`);\n  if (!res.ok || res.status >= 400) throw new Error(\"HTTP \" + res.status + \" </script>\");\n  return (await res.json()) as Event<T>[];\n}",
    },
    context: { highlighted: trustedHtml("<span class=\"hljs-keyword\">import</span> <span class=\"hljs-keyword\">type</span> { <span class=\"hljs-title class_\">Handler</span> } <span class=\"hljs-keyword\">from</span> <span class=\"hljs-string\">&quot;./types&quot;</span>;\n\n<span class=\"hljs-keyword\">interface</span> <span class=\"hljs-title class_\">Event</span>&lt;T <span class=\"hljs-keyword\">extends</span> <span class=\"hljs-built_in\">object</span> = {}&gt; { <span class=\"hljs-attr\">id</span>: <span class=\"hljs-built_in\">string</span>; <span class=\"hljs-attr\">payload</span>: T }\n\n<span class=\"hljs-keyword\">export</span> <span class=\"hljs-keyword\">async</span> <span class=\"hljs-keyword\">function</span> load&lt;T <span class=\"hljs-keyword\">extends</span> <span class=\"hljs-built_in\">object</span>&gt;(<span class=\"hljs-attr\">url</span>: <span class=\"hljs-built_in\">string</span>, limit = <span class=\"hljs-number\">2</span>): <span class=\"hljs-title class_\">Promise</span>&lt;<span class=\"hljs-title class_\">Event</span>&lt;T&gt;[]&gt; {\n  <span class=\"hljs-comment\">// Escape check: &lt;b&gt;bold&lt;/b&gt; &amp;&amp; &quot;quotes&quot; &amp; &#x27;apostrophes&#x27; → é</span>\n  <span class=\"hljs-keyword\">const</span> res = <span class=\"hljs-keyword\">await</span> <span class=\"hljs-title function_\">fetch</span>(<span class=\"hljs-string\">`<span class=\"hljs-subst\">${url}</span>?limit=<span class=\"hljs-subst\">${limit}</span>&amp;cursor=sample_2`</span>);\n  <span class=\"hljs-keyword\">if</span> (!res.<span class=\"hljs-property\">ok</span> || res.<span class=\"hljs-property\">status</span> &gt;= <span class=\"hljs-number\">400</span>) <span class=\"hljs-keyword\">throw</span> <span class=\"hljs-keyword\">new</span> <span class=\"hljs-title class_\">Error</span>(<span class=\"hljs-string\">&quot;HTTP &quot;</span> + res.<span class=\"hljs-property\">status</span> + <span class=\"hljs-string\">&quot; &lt;/script&gt;&quot;</span>);\n  <span class=\"hljs-keyword\">return</span> (<span class=\"hljs-keyword\">await</span> res.<span class=\"hljs-title function_\">json</span>()) <span class=\"hljs-keyword\">as</span> <span class=\"hljs-title class_\">Event</span>&lt;T&gt;[];\n}") },
  },
  {
    name: "diff-highlighted",
    data: {
      type: "code",
      language: "diff",
      source: "diff --git a/src/events.ts b/src/events.ts\n--- a/src/events.ts\n+++ b/src/events.ts\n@@ -3,6 +3,8 @@ export async function load(url: string) {\n   const res = await get(url);\n-  if (!res.ok) throw new Error(\"failed\");\n+  if (!res.ok || res.status >= 400) {\n+    throw new Error(\"HTTP \" + res.status);\n+  }\n   return res.json();\n }",
    },
    context: { highlighted: trustedHtml("<span class=\"hljs-comment\">diff --git a/src/events.ts b/src/events.ts</span>\n<span class=\"hljs-comment\">--- a/src/events.ts</span>\n<span class=\"hljs-comment\">+++ b/src/events.ts</span>\n<span class=\"hljs-meta\">@@ -3,6 +3,8 @@</span> export async function load(url: string) {\n   const res = await get(url);\n<span class=\"hljs-deletion\">-  if (!res.ok) throw new Error(&quot;failed&quot;);</span>\n<span class=\"hljs-addition\">+  if (!res.ok || res.status &gt;= 400) {</span>\n<span class=\"hljs-addition\">+    throw new Error(&quot;HTTP &quot; + res.status);</span>\n<span class=\"hljs-addition\">+  }</span>\n   return res.json();\n }") },
  },
] satisfies { name: string; data: Code; context?: { highlighted: TrustedHtml } }[];
