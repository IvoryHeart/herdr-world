import {
  Download,
  Focus,
  Headphones,
  HelpCircle,
  LogOut,
  Megaphone,
  MessagesSquare,
  Plug,
  Search,
  Settings,
  Smartphone,
  UserCog,
  Volume2,
  VolumeX,
} from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";
import {
  CHIME_DEVICE_CHANGED_EVENT,
  chimeDevice,
  setChimeDevice,
} from "../chimes/chimeCenter";
import { ConfigMenuItem } from "../components/ConfigMenuItem";
import { shortcutLabel } from "../shortcutPreferences";
import { useFocusClock } from "../world/FocusControls";

function subscribeChimes(listener: () => void) {
  window.addEventListener(CHIME_DEVICE_CHANGED_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHIME_DEVICE_CHANGED_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
const chimesOn = () => chimeDevice().on;

/** A titled group of Menu rows; a group with no rows shows nothing. */
function MenuGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = `config-menu-group-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="config-menu-group" role="group" aria-labelledby={id}>
      <h3 id={id} className="config-menu-group-title">
        {title}
      </h3>
      {children}
    </div>
  );
}

/**
 * The Menu (#1035): the few things people do every day. Everything else is
 * in Settings and its search. Rows sit in groups by what people do (#1998):
 * agents and rooms, views, integrations and Settings, then help and
 * community, the most used first. A phone shows the same rows in the same
 * order; only the shortcut hints differ.
 */
export function ShortMenu({
  zenMode,
  zenAvailable,
  mobile,
  updateLabel,
  updateDisabled,
  updateNote,
  signedIn,
  loggingOut,
  logoutError,
  onSettings,
  onFind,
  onAgentProfiles,
  onFocus,
  onZen,
  onUpdate,
  onDiscord,
  onDiscussions,
  onLogOut,
}: {
  zenMode: boolean;
  zenAvailable: boolean;
  mobile: boolean;
  updateLabel: string | null;
  updateDisabled: boolean;
  updateNote: string | null;
  signedIn: boolean;
  loggingOut: boolean;
  logoutError: string;
  onSettings: (target: string | null) => void;
  onFind: () => void;
  /** Opens the agent profile editor, where this World has one. */
  onAgentProfiles?: () => void;
  /** Opens the Focus dialog (#1131). */
  onFocus: () => void;
  onZen: () => void;
  onUpdate: () => void;
  /** Opens the community Discord in a new tab: where Tell us goes first. */
  onDiscord: () => void;
  /** Opens the project's Show and tell discussions: Tell us, second. */
  onDiscussions: () => void;
  onLogOut: () => void;
}) {
  const focus = useFocusClock();
  const chimes = useSyncExternalStore(subscribeChimes, chimesOn);
  return (
    <div className="config-section config-short-menu">
      {/* An available update leads the Menu, above every group. */}
      {updateLabel ? (
        <ConfigMenuItem
          icon={<Download size={15} />}
          className="config-update-item config-menu-item-row"
          label={updateLabel}
          description={updateDisabled ? undefined : "Install and restart"}
          primary={!updateDisabled}
          disabled={updateDisabled}
          onClick={onUpdate}
        />
      ) : null}
      {updateNote ? (
        <p className="config-update-reason" role="note">
          {updateNote}
        </p>
      ) : null}
      <MenuGroup title="Agents and rooms">
        <ConfigMenuItem
          icon={<Search size={15} />}
          label="Find or act"
          description={
            mobile
              ? "Search World, settings and commands"
              : `Search World, settings and commands · ${shortcutLabel("command.menu")}`
          }
          className="config-menu-item-row"
          onClick={onFind}
        />
        {onAgentProfiles ? (
          <ConfigMenuItem
            icon={<UserCog size={15} />}
            label="Agent profiles"
            description="How each kind of agent starts and looks"
            className="config-menu-item-row"
            onClick={onAgentProfiles}
          />
        ) : null}
      </MenuGroup>
      <MenuGroup title="Views">
        {zenAvailable ? (
          <div className="config-preference-row">
            <span className="config-item-icon">
              <Focus size={15} />
            </span>
            <div className="config-item-copy">
              <strong>Zen mode</strong>
              <span>
                {zenMode ? "Enabled" : "Disabled"}
                {mobile ? "" : ` · ${shortcutLabel("zen.toggle")}`}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Zen mode"
              aria-checked={zenMode}
              className={"settings-switch" + (zenMode ? " is-on" : "")}
              onClick={onZen}
            >
              <span />
            </button>
          </div>
        ) : null}
        <ConfigMenuItem
          icon={<Headphones size={15} />}
          label="Focus"
          description={
            focus.held
              ? `Focused · ${focus.left} · End now`
              : "Hold chimes and notifications for a while"
          }
          className="config-menu-item-row"
          onClick={onFocus}
        />
        {/* Chimes off in one click (#1737): this device only, like Settings →
            Sounds; off also keeps notifications silent. */}
        <div className="config-preference-row">
          <span className="config-item-icon">
            {chimes ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </span>
          <div className="config-item-copy">
            <strong>Chimes</strong>
            <span>
              {chimes ? "On · this device only" : "Off · this device only"}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Chimes"
            aria-checked={chimes}
            className={"settings-switch" + (chimes ? " is-on" : "")}
            onClick={() => setChimeDevice({ ...chimeDevice(), on: !chimes })}
          >
            <span />
          </button>
        </div>
      </MenuGroup>
      <MenuGroup title="Integrations and Settings">
        <ConfigMenuItem
          icon={<Settings size={15} />}
          label="Settings"
          description="Every setting and command, with search"
          className="config-menu-item-row"
          onClick={() => onSettings(null)}
        />
        <ConfigMenuItem
          icon={<Plug size={15} />}
          label="Integrations"
          description="Runtimes, sources, harnesses and the vault"
          className="config-menu-item-row"
          onClick={() => onSettings("integrations.all")}
        />
        {signedIn ? (
          <>
            <ConfigMenuItem
              icon={<Smartphone size={15} />}
              label="Add a device"
              description="Sign in your phone or another computer"
              className="config-menu-item-row"
              onClick={() => onSettings("system.add-device")}
            />
            <ConfigMenuItem
              icon={<LogOut size={15} />}
              label={loggingOut ? "Logging out..." : "Log out"}
              description="End this browser session only"
              className="config-menu-item-row"
              disabled={loggingOut}
              onClick={onLogOut}
            />
            {logoutError ? (
              <p className="config-logout-error" role="alert">
                {logoutError}
              </p>
            ) : null}
          </>
        ) : null}
      </MenuGroup>
      <MenuGroup title="Help and community">
        <ConfigMenuItem
          icon={<HelpCircle size={15} />}
          label="Help"
          description="Tutorial, features, troubleshooting and changes"
          className="config-menu-item-row"
          onClick={() => onSettings("help")}
        />
        <ConfigMenuItem
          icon={<MessagesSquare size={15} />}
          label="Tell us on Discord"
          description="Say you use World, chat and ask other users"
          className="config-menu-item-row"
          onClick={onDiscord}
        />
        <ConfigMenuItem
          icon={<Megaphone size={15} />}
          label="Tell us in Discussions"
          description="Show and tell on GitHub"
          className="config-menu-item-row"
          onClick={onDiscussions}
        />
      </MenuGroup>
    </div>
  );
}
