import { SIGN_IN_HEADER } from "./sign-in";

/**
 * The full path of the running `herdr-world`, for a terminal that does not
 * search its folder yet (a new account's open terminal and `~/.local/bin`).
 * Home is written `~`, so the page names no user. Null when World is not the
 * standalone binary, or in Homebrew, whose folder is on PATH.
 */
export function worldCommandPath(
  execPath: string,
  home: string,
): string | null {
  if (!/(^|[\\/])herdr-world(-rc)?(\.exe)?$/.test(execPath)) return null;
  if (/[\\/]Cellar[\\/]/.test(execPath)) return null;
  const base = home.replace(/[\\/]+$/, "");
  return base && execPath.startsWith(`${base}/`)
    ? `~${execPath.slice(base.length)}`
    : execPath;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * The page a browser without a session gets. It asks for one thing: the PIN
 * when one is configured, else the password when one was chosen, otherwise
 * the six digits another device shows; the others are one tap away. A
 * one-time link lands here too and signs in without asking.
 *
 * `returnPath` is a same-origin path the caller has validated.
 */
export function renderSignInPage(options: {
  returnPath: string;
  /** The request came from the computer running World, by its own address. */
  onThisComputer: boolean;
  /** A password was chosen in Settings or set in the configuration. */
  hasPassword: boolean;
  /** A PIN is configured (HERDR_WORLD_PIN): asked for first. */
  pin?: boolean;
  /** The generated key works as a recovery key (no fixed password). */
  recoveryKey?: boolean;
  /** `worldCommandPath` of the running World, when it has one. */
  commandPath?: string | null;
}): string {
  const {
    returnPath,
    onThisComputer,
    hasPassword,
    pin = false,
    recoveryKey = false,
    commandPath = null,
  } = options;
  const fullOpen = commandPath
    ? `<code>${escapeHtml(commandPath)} open</code>`
    : "";
  const first = pin ? "pin" : hasPassword ? "password" : "code";
  const modes = pin ? ["pin", "code", "password"] : ["code", "password"];
  const use: Record<string, string> = {
    pin: "Use the PIN",
    code: "Use a 6-digit code",
    password: hasPassword ? "Use a password" : "Use the recovery key",
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<title>Sign in · Herdr World</title>
<link rel="icon" type="image/png" href="/herdr-world-icon-192.png">
<style>
  *{box-sizing:border-box}
  [hidden]{display:none!important}
  :root{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#eeeef0;
    background:#141516;color-scheme:dark;--panel:#1c1d1f;--border:#383a3d;--muted:#a9abb0;
    --input:#141516;--accent:#a8c5ff;--error:#ffaaaa}
  body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;
    padding:32px 20px;background:radial-gradient(ellipse at 50% 0%,#a8c5ff0d,transparent 65%)}
  main{width:100%;max-width:400px}
  .brand{display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:28px;
    font-size:24px;font-weight:650;letter-spacing:-.7px}
  .brand img{width:48px;height:48px;border-radius:13px}
  .card{padding:32px;border:1px solid var(--border);border-radius:20px;background:var(--panel);
    box-shadow:0 16px 48px #00000014}
  h1{margin:0 0 20px;font-size:24px;font-weight:650;letter-spacing:-.6px}
  p{margin:0;color:var(--muted);font-size:14px;line-height:1.6}
  p strong{color:inherit;font-weight:650}
  label{display:block;margin-bottom:8px;font-size:13px;font-weight:600}
  .field{position:relative}
  input{width:100%;min-height:48px;padding:12px 14px;border-radius:10px;
    border:1px solid var(--border);background:var(--input);color:inherit;font:inherit;font-size:16px}
  #code{min-height:60px;text-align:center;font-size:28px;font-weight:600;letter-spacing:.3em;
    padding-left:calc(14px + .3em);font-variant-numeric:tabular-nums}
  #pw,#pin{padding-right:64px}
  button{font:inherit;cursor:pointer}
  :focus-visible{outline:2px solid var(--accent);outline-offset:3px}
  input:focus-visible{outline-offset:1px}
  .reveal{position:absolute;right:4px;top:4px;min-width:52px;min-height:40px;padding:0 8px;
    border:0;border-radius:7px;background:transparent;color:var(--muted);font-size:12px;font-weight:600}
  .submit{width:100%;min-height:48px;padding:12px;border:1px solid transparent;
    border-radius:10px;background:#ececee;color:#202124;font-size:14px;font-weight:650}
  .submit:hover:not(:disabled){background:#fff}
  .submit:disabled{opacity:.65;cursor:wait}
  .err{color:var(--error);font-size:13px;line-height:1.5;min-height:20px;margin:10px 0}
  .hint{margin-top:16px;font-size:13px}
  .other{display:block;width:100%;min-height:44px;margin-top:12px;padding:8px;border:0;border-radius:7px;
    background:transparent;color:var(--accent);font-size:13px}
  .here{margin-bottom:24px;padding-bottom:24px;border-bottom:1px solid var(--border)}
  .cmd{display:flex;align-items:center;gap:8px;margin-top:10px;padding:4px 4px 4px 14px;
    border:1px solid var(--border);border-radius:10px;background:var(--input)}
  code{font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
  p code{font-size:12.5px;white-space:nowrap}
  .cmd code{flex:1;padding:8px 0;-webkit-user-select:all;user-select:all}
  .copy{flex:none;min-width:60px;min-height:40px;padding:0 10px;border:0;border-radius:7px;
    background:transparent;color:var(--accent);font-size:13px;font-weight:600}
  @media(prefers-color-scheme:light){
    :root{background:#f5f5f3;color:#252629;color-scheme:light;--panel:#fff;--border:#dcdde0;
      --muted:#64666d;--input:#fafafa;--accent:#315fb4;--error:#b42332}
    .submit{background:#292a2c;color:#fff}.submit:hover:not(:disabled){background:#414245}
  }
  @media(max-width:380px){.card{padding:24px}body{padding:24px 16px}}
</style>
</head>
<body>
<main data-next="${escapeHtml(returnPath)}" data-mode="${first}">
  <div class="brand"><img src="/herdr-world-icon-192.png" alt="" width="48" height="48"><span>Herdr World</span></div>
  <section class="card" id="busy" aria-live="polite" hidden><h1 style="margin:0">Signing you in…</h1></section>
  <section class="card" id="card" aria-labelledby="heading">
    <h1 id="heading">Sign in</h1>
    ${
      onThisComputer
        ? `<div class="here">
      <p>You're on the computer that runs World. Run this in a terminal and you're in:</p>
      <div class="cmd"><code id="cmd">herdr-world open</code><button class="copy" id="copy" type="button" hidden>Copy</button></div>${
        fullOpen
          ? `
      <p class="hint" id="full-path">Says “command not found”? Use the full path: ${fullOpen}</p>`
          : ""
      }
    </div>`
        : ""
    }
    ${
      pin
        ? `<form id="pin-form"${first === "pin" ? "" : " hidden"}>
      <label for="pin">PIN</label>
      <div class="field">
        <input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="12"${first === "pin" && !onThisComputer ? " autofocus" : ""} aria-describedby="err">
      </div>
    </form>
    `
        : ""
    }<form id="code-form"${first === "code" ? "" : " hidden"}>
      <label for="code">6-digit code</label>
      <input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"${first === "code" && !onThisComputer ? " autofocus" : ""} aria-describedby="err">
    </form>
    <form id="pw-form"${first === "password" ? "" : " hidden"}>
      <label for="pw">${hasPassword ? "Password" : "Recovery key"}</label>
      <div class="field">
        <input id="pw" name="password" type="password" autocomplete="current-password" autocapitalize="none" spellcheck="false"${first === "password" ? " autofocus" : ""} aria-describedby="err">
        <button class="reveal" id="reveal" type="button" aria-label="Show what I typed" aria-controls="pw" aria-pressed="false">Show</button>
      </div>
    </form>
    <div class="err" id="err" role="alert"></div>
    <button class="submit" id="btn" type="submit" form="${first === "password" ? "pw" : first}-form">Sign in</button>
    <p class="hint" id="code-hint">Already signed in on another device? Use <strong>Add a device</strong> there, or run <code>herdr-world pair</code> on the World computer.</p>
    <p class="hint" id="pw-hint"${first === "password" ? "" : " hidden"}>${
      recoveryKey
        ? `${hasPassword ? "Forgot it? The recovery key works here too. " : ""}See the recovery key with <code>herdr-world auth show --reveal</code> on the World computer. `
        : ""
    }Locked out? Run <code>herdr-world open</code> on the World computer${fullOpen ? ` (or ${fullOpen})` : ""}, or scan the QR code from <strong>Add a device</strong>.</p>
    ${modes
      .map(
        (mode) =>
          `<button class="other" type="button" data-use="${mode}"${mode === first ? " hidden" : ""}>${use[mode]}</button>`,
      )
      .join("\n    ")}
    <noscript><p class="err">Turn on JavaScript to sign in.</p></noscript>
  </section>
</main>
<script>
${SIGN_IN_SCRIPT.replace("__PIN__", () => (pin ? PIN_SCRIPT : ""))}
</script>
</body>
</html>`;
}

// Only a World with a PIN serves a page that knows its endpoint.
const PIN_SCRIPT = `  $('pin-form').onsubmit=async event=>{
    event.preventDefault();
    if(!/^[0-9]{6,12}$/.test(pin.value)){err.textContent='Enter a PIN with 6-12 digits.';pin.focus();return;}
    if(await send('/api/login/pin',{pin:pin.value},'Wrong PIN. Try again, or use a code or your password.')===false){pin.value='';pin.focus();}
  };
`;

// `#k=<secret>` is a one-time link. It is taken out of the address before it
// is sent, so it stays out of the history and out of a copied address.
const SIGN_IN_SCRIPT = `  const $=id=>document.getElementById(id),main=document.querySelector('main');
  const code=$('code'),pw=$('pw'),pin=$('pin'),btn=$('btn'),err=$('err'),reveal=$('reveal');
  const others=[...document.querySelectorAll('[data-use]')];
  const forms={pin:'pin-form',code:'code-form',password:'pw-form'},fields={pin,code,password:pw};
  const OTHER_WAYS='run herdr-world open on the World computer, or scan the QR code.';
  const linkIn=()=>/^#k=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  let mode=main.dataset.mode,sending=false;
  const show=next=>{
    mode=next;err.textContent='';
    for(const [key,id] of Object.entries(forms))if($(id))$(id).hidden=key!==mode;
    $('pw-hint').hidden=mode!=='password';
    btn.setAttribute('form',forms[mode]);
    for(const button of others)button.hidden=button.dataset.use===mode;
  };
  const send=async(path,body,wrong)=>{
    if(sending)return;
    sending=true;err.textContent='';btn.disabled=true;
    try{
      const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json','${SIGN_IN_HEADER}':'1'},body:JSON.stringify(body)});
      if(r.ok){location.replace(main.dataset.next+location.hash);return true;}
      if(r.status===429){
        const wait=Math.ceil((Number(r.headers.get('retry-after'))||60)/60);
        err.textContent='Too many tries. Wait '+wait+(wait===1?' minute':' minutes')+' and try again, or '+OTHER_WAYS;
      }else if(r.status===401&&(await r.json().catch(()=>({}))).error==='code off')
        err.textContent='This code stopped working after 5 wrong tries. Show a new code and type it, or '+OTHER_WAYS;
      else err.textContent=r.status===401?wrong:'That did not work. Try again.';
    }catch{err.textContent="Can't reach World. Check your connection and try again.";}
    sending=false;btn.disabled=false;
    return false;
  };
  const sendCode=async()=>{
    const digits=code.value.replace(/\\D/g,'');
    if(digits.length!==6){err.textContent='Enter all 6 digits.';return;}
    if(await send('/api/login/code',{code:digits},'That code is wrong or has expired. Check it, or show a new one.')===false){code.value='';code.focus();}
  };
  $('code-form').onsubmit=event=>{event.preventDefault();return sendCode();};
  code.oninput=()=>{if(code.value.replace(/\\D/g,'').length===6)sendCode();};
__PIN__  $('pw-form').onsubmit=async event=>{
    event.preventDefault();
    if(!pw.value){pw.focus();return;}
    if(await send('/api/login',{password:pw.value},'That is not right. Try again.')===false){pw.value='';pw.focus();}
  };
  reveal.onclick=()=>{
    const on=pw.type==='password';
    pw.type=on?'text':'password';
    reveal.textContent=on?'Hide':'Show';
    reveal.setAttribute('aria-label',on?'Hide what I typed':'Show what I typed');
    reveal.setAttribute('aria-pressed',String(on));
  };
  for(const button of others)button.onclick=()=>{show(button.dataset.use);fields[mode].focus();};
  show(mode);
  const copy=$('copy');
  if(copy&&globalThis.isSecureContext&&navigator.clipboard){
    copy.hidden=false;
    copy.onclick=async()=>{try{await navigator.clipboard.writeText($('cmd').textContent);copy.textContent='Copied';}catch{}};
  }
  // A link pasted into this open tab changes only the part after #, which
  // reloads nothing: take it when it arrives, as on load.
  const useLink=()=>{
    const link=linkIn();
    if(!link||sending)return;
    history.replaceState(null,'',location.pathname+location.search);
    $('card').hidden=true;$('busy').hidden=false;
    send('/api/login/link',{secret:link[1]},'This link has expired or was already used. Ask for a new one, or enter a code.').then(done=>{
      if(done)return;
      $('busy').hidden=true;$('card').hidden=false;
    });
  };
  addEventListener('hashchange',useLink);
  useLink();`;
