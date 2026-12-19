#!/usr/bin/env python3
"""Render openapi.yaml into a self-contained HTML reference page.

Usage: python3 tools/render-html.py openapi.yaml public-api.html (needs PyYAML).
"""
import html
import re
import sys

import yaml

spec_path, out_path = sys.argv[1], sys.argv[2]
spec = yaml.safe_load(open(spec_path, encoding="utf-8"))
schemas = spec["components"]["schemas"]
responses = spec["components"]["responses"]


def esc(text):
    return html.escape(str(text), quote=True)


def inline(text):
    text = esc(text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(https://[^\s<,)]*[^\s<,).])", r'<a href="\1">\1</a>', text)
    return text


def markdown(text):
    """Small Markdown subset used in the spec: paragraphs, '- ' lists and pipe tables."""
    out, lines, i = [], (text or "").strip().splitlines(), 0
    while i < len(lines):
        line = lines[i].rstrip()
        if line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r"-+", c) for c in cells):
                    rows.append(cells)
                i += 1
            head, *body = rows
            out.append("<div class=scroll><table><thead><tr>" + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>" +
                       "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body) +
                       "</tbody></table></div>")
            continue
        if line.startswith("- "):
            items = []
            while i < len(lines) and (lines[i].startswith("- ") or lines[i].startswith("  ")):
                if lines[i].startswith("- "):
                    items.append(lines[i][2:].strip())
                else:
                    items[-1] += " " + lines[i].strip()
                i += 1
            out.append("<ul>" + "".join(f"<li>{inline(x)}</li>" for x in items) + "</ul>")
            continue
        if not line:
            i += 1
            continue
        para = []
        while i < len(lines) and lines[i].strip() and not lines[i].startswith(("|", "- ")):
            para.append(lines[i].strip())
            i += 1
        out.append(f"<p>{inline(' '.join(para))}</p>")
    return "\n".join(out)


def ref_name(ref):
    return ref.rsplit("/", 1)[-1]


def type_label(schema):
    if "$ref" in schema:
        name = ref_name(schema["$ref"])
        return f'<a href="#schema-{name}">{name}</a>'
    if "oneOf" in schema:
        return " | ".join(type_label(s) for s in schema["oneOf"])
    if "allOf" in schema:
        return " + ".join(type_label(s) for s in schema["allOf"])
    t = schema.get("type", "object")
    if t == "array":
        return f"array of {type_label(schema.get('items', {}))}"
    if isinstance(t, list):
        t = " | ".join(t)
    extra = []
    if "enum" in schema:
        extra.append(" · ".join(f"<code>{esc(v)}</code>" for v in schema["enum"]))
    if "const" in schema:
        extra.append(f"<code>{esc(schema['const'])}</code>")
    for key, label in (("minimum", "min"), ("maximum", "max"), ("default", "default")):
        if key in schema:
            extra.append(f"{label} {esc(schema[key])}")
    return esc(t) + (f" <span class=meta>({', '.join(extra)})</span>" if extra else "")


def schema_table(schema):
    rows = []
    parts = schema.get("allOf", [schema])
    for part in parts:
        if "$ref" in part:
            rows.append(f'<tr><td colspan=3>All fields of <a href="#schema-{ref_name(part["$ref"])}">{ref_name(part["$ref"])}</a></td></tr>')
            continue
        required = set(part.get("required", []))
        for name, prop in part.get("properties", {}).items():
            rows.append(f"<tr><td><code>{esc(name)}</code>{' <span class=req>required</span>' if name in required else ''}</td>"
                        f"<td>{type_label(prop)}</td><td>{inline(prop.get('description', ''))}</td></tr>")
    if not rows:
        return "<p class=meta>Free-form object.</p>"
    return "<div class=scroll><table><thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead><tbody>" + "".join(rows) + "</tbody></table></div>"


def response_html(code, resp):
    if "$ref" in resp:
        resp = responses[ref_name(resp["$ref"])]
    schema = resp.get("content", {}).get("application/json", {}).get("schema", {})
    return f"<tr><td><code>{esc(code)}</code></td><td>{markdown(resp.get('description', ''))}</td><td>{type_label(schema) if schema else ''}</td></tr>"


nav, body = [], []
for path, ops in spec["paths"].items():
    for method, op in ops.items():
        anchor = op["operationId"]
        nav.append(f'<li><a href="#{anchor}"><span class="verb {method}">{method.upper()}</span> {esc(path)}</a></li>')
        params = "".join(
            f"<tr><td><code>{esc(p['name'])}</code></td><td>{type_label(p.get('schema', {}))}</td><td>{inline(p.get('description', ''))}</td></tr>"
            for p in op.get("parameters", []))
        req = ""
        if "requestBody" in op:
            req = "<h4>Request body (JSON)</h4>" + schema_table(op["requestBody"]["content"]["application/json"]["schema"])
        body.append(
            f'<section class=op id="{anchor}"><h3><span class="verb {method}">{method.upper()}</span> '
            f"<code>{esc(spec['servers'][0]['url'])}{esc(path)}</code></h3>"
            f"<p class=summary>{inline(op.get('summary', ''))}</p>{markdown(op.get('description', ''))}"
            + (f"<h4>Query parameters</h4><div class=scroll><table><thead><tr><th>Name</th><th>Type</th><th>Description</th></tr></thead><tbody>{params}</tbody></table></div>" if params else "")
            + req
            + "<h4>Responses</h4><div class=scroll><table><thead><tr><th>Status</th><th>Meaning</th><th>Body</th></tr></thead><tbody>"
            + "".join(response_html(c, r) for c, r in op["responses"].items()) + "</tbody></table></div></section>")

schema_html = "".join(
    f'<section class=schema id="schema-{name}"><h3>{esc(name)}</h3>{markdown(s.get("description", ""))}'
    + (schema_table(s) if s.get("type", "object") == "object" or "allOf" in s else f"<p>{type_label(s)}</p>")
    + "</section>" for name, s in schemas.items())

info = spec["info"]
page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(info['title'])} {esc(info['version'])} — Reference</title>
<meta name="description" content="{esc(info['summary'])}">
<style>
:root {{ color-scheme: light dark; --bg:#0b1020; --panel:#121933; --text:#e7ebf5; --muted:#9aa6c4; --line:#26305a; --accent:#5b8cff; --code:#1a2347; }}
@media (prefers-color-scheme: light) {{ :root {{ --bg:#f6f7fb; --panel:#fff; --text:#141a2e; --muted:#5b6582; --line:#dfe3ef; --accent:#2f5fe0; --code:#eef1f9; }} }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--text); font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }}
a {{ color:var(--accent); }}
header {{ padding:32px 24px 8px; max-width:1100px; margin:auto; }}
header h1 {{ margin:0 0 4px; font-size:28px; }}
.layout {{ display:grid; grid-template-columns:240px 1fr; gap:32px; max-width:1100px; margin:auto; padding:16px 24px 64px; }}
nav {{ position:sticky; top:16px; align-self:start; font-size:14px; }}
nav ul {{ list-style:none; padding:0; margin:0 0 16px; }} nav li {{ margin:6px 0; }}
nav a {{ text-decoration:none; color:var(--text); }}
main {{ min-width:0; }} main section {{ background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:20px 24px; margin:0 0 20px; }}
h2 {{ margin:36px 0 12px; font-size:20px; }} h3 {{ margin:0 0 8px; font-size:17px; }} h4 {{ margin:20px 0 6px; font-size:14px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); }}
code {{ background:var(--code); border-radius:4px; padding:1px 5px; font:13px ui-monospace,SFMono-Regular,Menlo,monospace; }}
pre {{ background:var(--code); border-radius:8px; padding:12px 14px; overflow-x:auto; }} pre code {{ background:none; padding:0; }}
.scroll {{ overflow-x:auto; }} table {{ width:100%; min-width:520px; border-collapse:collapse; font-size:14px; margin:8px 0; }}
th,td {{ text-align:left; vertical-align:top; padding:7px 8px; border-bottom:1px solid var(--line); }}
th {{ color:var(--muted); font-weight:600; }}
.meta,.summary {{ color:var(--muted); }} .req {{ color:#e0794b; font-size:12px; }}
.verb {{ display:inline-block; min-width:44px; text-align:center; border-radius:4px; padding:0 6px; font:600 12px ui-monospace,monospace; color:#fff; }}
.verb.get {{ background:#2b8a5b; }} .verb.post {{ background:#c27a1a; }}
.files a {{ margin-right:16px; }}
@media (max-width:800px) {{ .layout {{ grid-template-columns:1fr; padding:12px; }} nav {{ position:static; }} main section {{ padding:16px; }} }}
</style>
</head>
<body>
<header>
<p class=meta><a href="https://bi3lyx.com">bi3lyx.com</a> · Developers</p>
<h1>{esc(info['title'])} <span class=meta>v{esc(info['version'])}</span></h1>
<p>{esc(info['summary'])}</p>
<p class=files><a href="/downloads/bi3lyx-public-api-{esc(info['version'])}.openapi.yaml">OpenAPI 3.1 (YAML)</a><a href="/downloads/bi3lyx-api-tools-{esc(info['version'])}.tar.gz">Developer tools (.tar.gz)</a><a href="/downloads/SHA256SUMS.developer">SHA-256</a></p>
</header>
<div class=layout>
<nav><strong>Endpoints</strong><ul>{''.join(nav)}</ul><strong><a href="#schemas">Schemas</a></strong></nav>
<main>
<section><h2 style="margin-top:0">Overview</h2>{markdown(info['description'])}
<h4>Quick start</h4>
<pre><code>curl "https://bi3lyx.com/api/explorer?type=overview"
curl "https://bi3lyx.com/api/wallet?type=wallet&amp;addresses=bi31...,bi31...&amp;limit=20"
curl -X POST https://bi3lyx.com/api/wallet -H 'Content-Type: application/json' \\
     -d '{{"action":"broadcast","rawTx":"&lt;signed transaction hex&gt;"}}'</code></pre></section>
<h2>Endpoints</h2>
{''.join(body)}
<h2 id=schemas>Schemas</h2>
{schema_html}
<p class=meta>Generated from openapi.yaml. License {esc(info['license']['name'])}.</p>
</main>
</div>
</body>
</html>
"""
open(out_path, "w", encoding="utf-8").write(page)
print(f"wrote {out_path} ({len(page)} bytes)")
