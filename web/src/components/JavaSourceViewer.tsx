import { useEffect, useMemo, useState } from "react";
import { Icon } from "../lib/Icons";

/**
 * Browses the Pygments-rendered launcher sources produced by
 * tools/java_to_html.py into web/public/java/.
 *
 * Those pages are complete HTML documents (as the original conversion script
 * emits), so they are shown in a sandboxed iframe rather than inlined —
 * inlining a full document would fight the app's own styles and CSP.
 */

export interface JavaManifest {
  formatVersion: number;
  generatedFrom: string;
  style: string;
  totalLines: number;
  files: {
    file: string;
    package: string | null;
    type: string;
    lines: number;
    bytes: number;
    path: string;
    source: string;
  }[];
}

const BASE = "/java";

export function useJavaManifest() {
  const [manifest, setManifest] = useState<JavaManifest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`${BASE}/manifest.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json();
      })
      .then((m: JavaManifest) => alive && setManifest(m))
      .catch(() => alive && setError("Java sources are not generated in this build."));
    return () => {
      alive = false;
    };
  }, []);

  return { manifest, error };
}

export function JavaSourceViewer({ autoSelect }: { autoSelect?: string }) {
  const { manifest, error } = useJavaManifest();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const files = useMemo(() => {
    if (!manifest) return [];
    const q = query.trim().toLowerCase();
    return manifest.files.filter(
      (f) =>
        !q ||
        f.file.toLowerCase().includes(q) ||
        f.type.toLowerCase().includes(q) ||
        (f.package ?? "").toLowerCase().includes(q),
    );
  }, [manifest, query]);

  useEffect(() => {
    if (!manifest) return;
    if (selected && manifest.files.some((f) => f.path === selected)) return;
    const wanted =
      manifest.files.find((f) => f.path === autoSelect) ??
      manifest.files.find((f) => /EntryPoint\.java$/.test(f.file)) ??
      manifest.files[0];
    setSelected(wanted?.path ?? null);
  }, [manifest, autoSelect, selected]);

  if (error) {
    return (
      <div className="panel" style={{ padding: 18 }}>
        <div className="hstack" style={{ gap: 8, marginBottom: 6 }}>
          <Icon name="terminal" size={15} />
          <b style={{ fontSize: 13 }}>Java sources not generated</b>
        </div>
        <p className="small muted" style={{ lineHeight: 1.6 }}>
          {error} Run <code className="mono">python3 tools/java_to_html.py libraries/launcher --out web/public/java</code>{" "}
          and reload.
        </p>
      </div>
    );
  }

  const current = manifest?.files.find((f) => f.path === selected) ?? null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 250px) minmax(0, 1fr)", gap: 12 }} className="java-split">
      <div className="panel" style={{ padding: 10, maxHeight: 520, overflow: "auto" }}>
        <div className="search" style={{ marginBottom: 8 }}>
          <Icon name="search" size={13} />
          <input
            className="input"
            style={{ height: 30, fontSize: 12 }}
            placeholder="Filter sources…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter Java sources"
          />
        </div>
        {!manifest ? (
          <div className="shimmer" style={{ height: 200 }} />
        ) : (
          <div className="vstack" style={{ gap: 2 }}>
            {files.map((f) => (
              <button
                key={f.path}
                className="side-link"
                data-active={selected === f.path}
                onClick={() => setSelected(f.path)}
                title={f.source}
                style={{ gap: 6 }}
              >
                <Icon name="list" size={12} />
                <span className="truncate">{f.file}</span>
                <span className="count">{f.lines}</span>
              </button>
            ))}
            {!files.length && <p className="small muted" style={{ padding: 8 }}>No match.</p>}
          </div>
        )}
      </div>

      <div className="panel" style={{ overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 320 }}>
        <div
          className="hstack"
          style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)", gap: 8, flexWrap: "wrap" }}
        >
          <Icon name="terminal" size={13} />
          <span className="mono small">{current?.file ?? "—"}</span>
          {current?.package && <span className="badge">{current.package}</span>}
          {current && <span className="badge">{current.lines} lines</span>}
          <div className="grow" />
          {current && (
            <a
              className="btn"
              data-size="sm"
              href={`${BASE}/${current.path}`}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="external" size={12} />
              Open page
            </a>
          )}
        </div>
        {current ? (
          <iframe
            key={current.path}
            title={`${current.file} source`}
            src={`${BASE}/${current.path}`}
            sandbox="allow-same-origin"
            style={{ border: "none", width: "100%", height: 460, background: "#272822" }}
          />
        ) : (
          <div className="shimmer" style={{ margin: 12, flex: 1 }} />
        )}
        <div
          className="hstack small muted"
          style={{ padding: "8px 12px", borderTop: "1px solid var(--border)", gap: 6 }}
        >
          <Icon name="info" size={12} />
          Rendered by <span className="mono">tools/java_to_html.py</span> with Pygments ({manifest?.style ?? "monokai"}).
          {manifest && ` ${manifest.files.length} files · ${manifest.totalLines} lines.`}
        </div>
      </div>
    </div>
  );
}
