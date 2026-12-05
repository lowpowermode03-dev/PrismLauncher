#!/usr/bin/env python3
"""
Convert Prism Launcher's Java launcher sources to syntax-highlighted HTML.

This is the generalised form of the one-file recipe:

    convert_java_to_html("HelloWorld.java", "HelloWorld.html")

It keeps that function's behaviour (a self-contained HTML document, monokai,
line numbers) and adds:

  * a directory / recursive mode, because the launcher is a package tree,
  * a small index page + manifest.json so the web port can list and embed the
    pages without hard-coding paths.

The generated pages are what Prism Web shows when you "launch": the browser
cannot start a JVM, so it hands you the actual code the JVM would run,
highlighted, instead.

Usage:
    python3 tools/java_to_html.py libraries/launcher --out web/public/java
    python3 tools/java_to_html.py libraries/launcher/org/prismlauncher/launcher/Launcher.java \\
        --out /tmp/v --flat

Requires: pip install pygments
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import JavaLexer

STYLE = "monokai"
# Bumped whenever the emitted markup changes, so the web port can detect stale
# artifacts instead of silently serving an old build.
FORMAT_VERSION = 1


def convert_java_to_html(java_file_path: str | Path, output_html_path: str | Path, *, title: str | None = None) -> str:
    """Render one .java file to a complete, self-contained HTML document."""
    java_file_path = Path(java_file_path)
    output_html_path = Path(output_html_path)

    with open(java_file_path, "r", encoding="utf-8") as java_file:
        java_code = java_file.read()

    formatter = HtmlFormatter(full=True, linenos=True, style=STYLE, title=title or java_file_path.name)
    html_output = highlight(java_code, JavaLexer(), formatter)

    output_html_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_html_path, "w", encoding="utf-8") as html_file:
        html_file.write(html_output)

    return html_output


def collect_java_files(source: Path, recursive: bool) -> list[Path]:
    if source.is_file():
        return [source] if source.suffix == ".java" else []
    pattern = "**/*.java" if recursive else "*.java"
    return sorted(p for p in source.glob(pattern) if p.is_file())


def rel_output_name(java_file: Path, root: Path, flat: bool) -> str:
    if flat:
        return java_file.with_suffix(".html").name
    try:
        return java_file.relative_to(root).with_suffix(".html").as_posix()
    except ValueError:
        return java_file.with_suffix(".html").name


def describe(java_file: Path) -> dict:
    """Cheap metadata for the index/manifest: package, first public type, lines."""
    package = None
    public_type = None
    lines = 0
    with open(java_file, "r", encoding="utf-8") as f:
        for line in f:
            lines += 1
            stripped = line.strip()
            if package is None and stripped.startswith("package "):
                package = stripped[len("package "):].rstrip(";").strip()
            if public_type is None and stripped.startswith(("public class ", "public interface ", "public enum ")):
                parts = stripped.split()
                public_type = parts[2].split("<")[0]
    return {
        "file": java_file.name,
        "package": package,
        "type": public_type or java_file.stem,
        "lines": lines,
        "bytes": java_file.stat().st_size,
    }


def write_index(out_dir: Path, entries: list[dict], formatter_css: str) -> None:
    rows = "\n".join(
        f'      <tr><td><a href="{e["path"]}">{e["type"]}</a></td>'
        f'<td class="mono">{e["package"] or "&mdash;"}</td>'
        f'<td class="mono dim">{e["file"]}</td>'
        f'<td class="num">{e["lines"]}</td></tr>'
        for e in entries
    )
    total_lines = sum(e["lines"] for e in entries)
    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prism Launcher &mdash; Java launcher sources</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin: 0; padding: 32px; background: #1f1f1f; color: #f8f8f2;
         font: 14px/1.6 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; }}
  h1 {{ font-size: 20px; margin: 0 0 4px; letter-spacing: -0.01em; }}
  .sub {{ color: #a7a7a7; font-size: 12.5px; margin-bottom: 22px; }}
  table {{ border-collapse: collapse; width: 100%; max-width: 980px; }}
  th, td {{ text-align: left; padding: 9px 12px; border-bottom: 1px solid #343434; }}
  th {{ font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; color: #9a9a9a; font-weight: 700; }}
  tr:hover td {{ background: #292929; }}
  a {{ color: #a68cff; text-decoration: none; font-weight: 600; }}
  a:hover {{ text-decoration: underline; }}
  .mono {{ font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 12px; }}
  .dim {{ color: #a7a7a7; }}
  .num {{ text-align: right; font-variant-numeric: tabular-nums; color: #d6d6d6; }}
  footer {{ margin-top: 22px; color: #8d8d8d; font-size: 11.5px; max-width: 980px; }}
</style>
</head>
<body>
  <h1>Prism Launcher &mdash; Java launcher sources</h1>
  <div class="sub">{len(entries)} files &middot; {total_lines} lines &middot; rendered with Pygments (monokai)</div>
  <table>
    <thead><tr><th>Type</th><th>Package</th><th>File</th><th class="num">Lines</th></tr></thead>
    <tbody>
{rows}
    </tbody>
  </table>
  <footer>
    These pages are generated from <code>libraries/launcher/**.java</code> by
    <code>tools/java_to_html.py</code>. Prism Web serves them when you launch: a browser
    cannot start a JVM, so it shows you the code the JVM would run instead.
  </footer>
  <style>{formatter_css}</style>
</body>
</html>
"""
    (out_dir / "index.html").write_text(html, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", nargs="+", help="Java file or directory to convert")
    parser.add_argument("--out", required=True, help="Output directory")
    parser.add_argument("--flat", action="store_true", help="Write all pages into one directory (no package tree)")
    parser.add_argument("--no-index", action="store_true", help="Skip index.html/manifest.json")
    args = parser.parse_args(argv)

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    sources = [Path(s) for s in args.source]
    java_files: list[Path] = []
    for src in sources:
        java_files.extend(collect_java_files(src, recursive=True))
    if not java_files:
        print("No .java files found.", file=sys.stderr)
        return 1

    roots = [s for s in sources if s.is_dir()] or [Path(".")]
    entries: list[dict] = []
    for java_file in java_files:
        root = next((r for r in roots if r == java_file or r in java_file.parents), roots[0])
        rel = rel_output_name(java_file, root, args.flat)
        target = out_dir / rel
        title = f"{describe(java_file)['type']} \u2014 {java_file.name}"
        convert_java_to_html(java_file, target, title=title)
        meta = describe(java_file)
        entries.append({**meta, "path": rel.replace("\\", "/"), "source": java_file.as_posix()})
        print(f"  {java_file} -> {target}")

    if not args.no_index:
        css = HtmlFormatter(style=STYLE).get_style_defs(".highlight")
        write_index(out_dir, entries, css)
        manifest = {
            "formatVersion": FORMAT_VERSION,
            "generatedFrom": "libraries/launcher",
            "style": STYLE,
            "totalLines": sum(e["lines"] for e in entries),
            "files": entries,
        }
        (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        print(f"  -> {out_dir / 'index.html'}\n  -> {out_dir / 'manifest.json'}")

    print(f"Converted {len(entries)} file(s) into {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
