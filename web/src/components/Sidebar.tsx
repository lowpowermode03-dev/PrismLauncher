import { Icon, type IconName } from "../lib/Icons";
import { useStore } from "../lib/store";
import { Tile } from "./Ui";
import type { Route } from "../lib/routes";

const NAV: { route: Route; label: string; icon: IconName }[] = [
  { route: "instances", label: "Instances", icon: "instances" },
  { route: "browse", label: "Browse", icon: "browse" },
  { route: "play", label: "Play", icon: "play" },
  { route: "world", label: "World", icon: "gamepad" },
  { route: "news", label: "News", icon: "news" },
  { route: "accounts", label: "Accounts", icon: "accounts" },
  { route: "settings", label: "Settings", icon: "settings" },
];

export function Sidebar({
  route,
  onNavigate,
}: {
  route: Route;
  onNavigate: (r: Route) => void;
}) {
  const { state, activeAccount } = useStore();

  return (
    <aside className="sidebar">
      <div className="brand">
        <img className="logo-on-dark" src="/logo-dark.svg" alt="Prism Launcher" />
        <img className="logo-on-light" src="/logo.svg" alt="Prism Launcher" />
        <span className="ver">WEB</span>
      </div>

      {NAV.slice(0, 3).map((item) => (
        <button
          key={item.route}
          className="nav-item"
          data-active={route === item.route || (item.route === "instances" && route === "instance")}
          onClick={() => onNavigate(item.route)}
        >
          <Icon name={item.icon} size={17} />
          <span>{item.label}</span>
          {item.route === "instances" && <span className="count">{state.instances.length}</span>}
        </button>
      ))}

      <button
        className="nav-item"
        data-active={route === "world"}
        onClick={() => onNavigate("world")}
      >
        <Icon name="gamepad" size={17} />
        <span>World</span>
        <span className="count" title="WebGPU">GPU</span>
      </button>

      <div className="nav-section">Community</div>
      {NAV.slice(4, 6).map((item) => (
        <button key={item.route} className="nav-item" data-active={route === item.route} onClick={() => onNavigate(item.route)}>
          <Icon name={item.icon} size={17} />
          <span>{item.label}</span>
        </button>
      ))}

      <div className="sidebar-spacer" />

      <button
        className="nav-item"
        data-active={route === "settings"}
        onClick={() => onNavigate("settings")}
      >
        <Icon name="settings" size={17} />
        <span>Settings</span>
      </button>

      <button className="account-chip" onClick={() => onNavigate("accounts")} title="Manage accounts">
        {activeAccount ? (
          <Tile
            label={activeAccount.username.slice(0, 2).toUpperCase()}
            accent={activeAccount.accent}
            size="sm"
            shape="round"
          />
        ) : (
          <Tile label="?" accent="#4a4658" size="sm" shape="round" />
        )}
        <div className="meta">
          <span className="name">{activeAccount?.username ?? "No account"}</span>
          <span className="kind">{activeAccount ? (activeAccount.kind === "offline" ? "Offline account" : "Microsoft") : "Sign in to play"}</span>
        </div>
      </button>
    </aside>
  );
}
