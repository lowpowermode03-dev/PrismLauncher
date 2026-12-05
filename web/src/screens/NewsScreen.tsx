import { useEffect, useState } from "react";
import { fetchNews } from "../lib/api";
import { Icon } from "../lib/Icons";
import { relativeTime } from "../lib/format";
import type { NewsPost, Source } from "../lib/types";
import { SourceNote } from "../components/Ui";

export function NewsScreen() {
  const [posts, setPosts] = useState<NewsPost[] | null>(null);
  const [source, setSource] = useState<Source | undefined>();

  useEffect(() => {
    fetchNews()
      .then((r) => {
        setPosts(r.posts);
        setSource(r.source);
      })
      .catch(() => setPosts([]));
  }, []);

  return (
    <div className="content-inner">
      <div className="hstack" style={{ marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.02em" }}>News</h2>
          <p className="small muted" style={{ marginTop: 2 }}>
            Launcher releases and announcements
          </p>
        </div>
        <div className="grow" />
        <SourceNote source={source} />
        <a className="btn" href="https://prismlauncher.org/news" target="_blank" rel="noreferrer">
          <Icon name="external" size={14} />
          prismlauncher.org
        </a>
      </div>

      {!posts ? (
        <div className="vstack" style={{ gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="shimmer" style={{ height: 96 }} />
          ))}
        </div>
      ) : (
        <div className="vstack" style={{ gap: 10 }}>
          {posts.map((p, i) => (
            <a
              key={`${p.title}-${i}`}
              className="card"
              href={p.url}
              target="_blank"
              rel="noreferrer"
              style={{ display: "block", padding: 16, transition: "border-color 160ms, transform 160ms" }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent) 38%, var(--border))";
                e.currentTarget.style.transform = "translateY(-1px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "";
                e.currentTarget.style.transform = "";
              }}
            >
              <div className="hstack" style={{ gap: 8, marginBottom: 6 }}>
                <span className="badge" data-tone={p.category === "Release" ? "ok" : "accent"}>
                  {p.category}
                </span>
                <span className="small muted">{new Date(p.date).toLocaleDateString()}</span>
                <span className="small muted">· {relativeTime(p.date)}</span>
                <div className="grow" />
                <Icon name="external" size={14} />
              </div>
              <h3 style={{ fontSize: 15, fontWeight: 680, letterSpacing: "-0.01em" }}>{p.title}</h3>
              <p className="small soft" style={{ marginTop: 5, lineHeight: 1.6 }}>
                {p.summary}
              </p>
              <div className="small muted" style={{ marginTop: 8 }}>
                {p.author}
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
