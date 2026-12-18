# YFi Control: UX and UI redesign

This is the full design spec. It is based on the app as it is today (`public/index.html`, `server.js`, `router.js`), so it only promises what the router code can do. Anything that needs new code is marked **Needs building**.

Four decisions came from the owner and apply everywhere:

1. **Blocking is a switch (toggle), not a button.**
2. **The user never sees "2 MACs".** One phone is one card with one switch. The app handles the rest.
3. **The router address can be changed on the sign-in screen.** Not every WiFi uses `192.168.1.1`.
4. **There is an Advanced settings area** for people who know a little more, so the app stays flexible.

---

## 1. UX diagnosis

Ranked by how much each problem hurts a non-technical user.

| # | Problem today | Why it hurts | Fix |
|---|---|---|---|
| 1 | Blocking does not work until the user finds "Security > MAC Filtering > BlackList" in the router portal | The main feature is dead on day one, and the instructions are for an engineer | A guided "One-time setup" screen with numbered steps and a "Check again" button |
| 2 | "2 MACs", "Partial (1/2 MACs)", "Block all", "Block MAC" | The user owns one phone and is asked to think about two of something they have never heard of | One card, one switch. If something is half done, say "This phone can still use the internet" with a **Fix it** button |
| 3 | Sign-in assumes `192.168.1.1` and shows only "Router sign in" | If the address is different, the user is stuck with no way forward | Show the address with a **Change** link, and offer to find the router automatically |
| 4 | Error messages come from code: "Could not find csrftoken on router page", "Router returned HTTP 500" | The user thinks they broke the router | Every error says what happened, why, and what to do next |
| 5 | No answer to "Is everything OK?" | The user has to read a table and count | One summary sentence at the top of Home |
| 6 | Block is a small button with a browser `confirm()` box, and no undo | It feels dangerous, and a wrong click is hard to take back | A switch, a clear dialog that names the device, and **Undo** in the message afterwards |
| 7 | Names like `Infinix-SMART-8`; renaming is hidden behind clicking the name | The user cannot tell which phone is their child's | Visible **Name this device** action, with suggestions like "Mama's phone" |
| 8 | "Unnamed rule" | Looks like a bug, and it is often the device they blocked | "Unknown device" with a **Who is this?** action |
| 9 | IP, MAC, dBm, Mbps, GHz on every row | The most space goes to the least useful information | Move all of it into **More details**, closed by default |
| 10 | 13.5px text, 12px gray labels, 26px buttons, dark theme forced by Windows setting | Hard to read and hard to click, especially on an old laptop | 16px minimum text, 44px targets, light theme by default |

---

## 2. Users, goals, scenarios

**Goals, in the user's words**

1. Who is using my WiFi?
2. Stop this person from using my WiFi.
3. Stop my kids from opening this website.
4. Why is my internet slow?

**Scenarios**

- **Tess, mother of two, speaks Bisaya.** It is 10 PM and her son is still gaming. She opens the app, sees "Jun's phone", turns its switch off, and confirms. In the morning she turns it back on.
- **Mang Rudy, boarding house owner.** A tenant has not paid. He searches "Room 3", finds "Room 3 laptop", and stops its internet. When the tenant pays, he turns it on again.
- **Aling Nena, sari-sari store owner.** Her internet is slow. Home says 14 devices are using her WiFi, and she only knows 6. She opens the unknown ones, names the ones she recognizes, and stops the rest.
- **Carlo, college student.** He helps his parents, and their router is at `192.168.100.1`. On the sign-in screen he clicks **Change**, types the new address, and signs in. Later he sets the text size to Large for his father.

---

## 3. Information architecture

Four sections, in a left sidebar. A sidebar because a desktop window has width to spare and little height at 1024x640.

```
Sign in ──► (first time only) Welcome, 3 steps ──► App

App
├── 1. Devices        "Who is using my WiFi?"         ← opens here
│      └── Device details (side panel)
│             ├── Rename
│             ├── Internet switch
│             └── More details (closed)
├── 2. Websites       "Which websites are stopped?"
├── 3. Help           "Something is wrong. What do I do?"
│      ├── My internet is slow
│      ├── Someone I don't know is on my WiFi
│      ├── I forgot which device is which
│      └── Restart the router
└── 4. Settings       "How should this app work?"
       ├── Basic: language, text size, light or dark
       └── Advanced settings (closed)

Bottom of sidebar, always in the same place: Sign out
```

The old **Network** tab is gone as a top-level tab. WiFi names go into Help, and technical router info goes into Advanced settings. Nobody opens an app to read a firmware version.

---

## 4. Screens

### 4.1 Sign in (with changeable router address)

```
┌────────────────────────────────────────────┐
│  YFi Control                               │
│                                            │
│  Sign in to your router                    │
│  Use the name and password for your        │
│  router. It is often on a sticker under    │
│  the router.                               │
│                                            │
│  User name                                 │
│  ┌──────────────────────────────────────┐  │
│  │                                      │  │
│  └──────────────────────────────────────┘  │
│  Password                                  │
│  ┌──────────────────────────────┬───────┐  │
│  │                              │ Show  │  │
│  └──────────────────────────────┴───────┘  │
│                                            │
│  ┌──────────────────────────────────────┐  │
│  │               Sign in                │  │
│  └──────────────────────────────────────┘  │
│                                            │
│  ────────────────────────────────────────  │
│  Router address: 192.168.1.1      Change   │
│  Made for TETCO WiFi. Other internet       │
│  companies have not been tested.           │
└────────────────────────────────────────────┘
```

After **Change**, the last block opens in place:

```
│  Router address                            │
│  ┌──────────────────────────────────────┐  │
│  │ 192.168.100.1                        │  │
│  └──────────────────────────────────────┘  │
│  Common: 192.168.1.1  192.168.0.1          │
│          192.168.100.1                     │
│  [ Find it for me ]  [ Test ]  [ Save ]    │
│                                            │
│  (check) We found a router at this address │
```

Element by element:

- **User name, Password, Show.** "Show" is a word, not only an eye icon. Typos in passwords are the most common sign-in failure.
- **Sticker hint.** It answers "what password?" before the user has to ask.
- **Router address, closed by default.** Most TETCO users never touch it. It is still visible, so a stuck user can find it.
- **Common addresses** are one-click chips. Typing dots and numbers is error-prone.
- **Find it for me** reads the default gateway from Windows. **Needs building.**
- **Test** checks that something answers at the address before any password is sent.
- **Only home-network addresses are accepted** (`192.168.x.x`, `10.x.x.x`, `172.16` to `172.31`). The app sends the router password to this address, so a typo or a scammer's address must not receive it.
- **The address is remembered** for next time.
- **The TETCO line** sets honest expectations. A different address is not enough if the router is a different model.

### 4.2 Devices (Home)

```
┌──────────────┬─────────────────────────────────────────────────────┐
│ YFi Control  │  5 devices are using your WiFi.                     │
│              │  Everything looks normal.                  Refresh  │
│ ▌Devices     │                                                     │
│  Websites    │  [ All 8 ] [ Using WiFi now 5 ] [ Stopped 1 ]        │
│  Help        │  ┌───────────────────────────────────────────────┐  │
│  Settings    │  │ Search by name                                │  │
│              │  └───────────────────────────────────────────────┘  │
│              │                                                     │
│              │  USING WIFI NOW                                     │
│              │  ┌───────────────────────────────────────────────┐  │
│              │  │ [phone]  Mama's phone              Internet   │  │
│              │  │          (check) Using WiFi now    [  (●) On ] │  │
│              │  ├───────────────────────────────────────────────┤  │
│              │  │ [laptop] Kuya's laptop             Internet   │  │
│              │  │          (check) Using WiFi now    [  (●) On ] │  │
│              │  ├───────────────────────────────────────────────┤  │
│              │  │ [laptop] This computer             Internet   │  │
│              │  │          You are using this now    Always on  │  │
│              │  └───────────────────────────────────────────────┘  │
│              │                                                     │
│              │  STOPPED                                            │
│              │  ┌───────────────────────────────────────────────┐  │
│              │  │ [phone]  Jun's phone               Internet   │  │
│              │  │          (stop) Internet stopped   [Off (●)  ] │  │
│              │  └───────────────────────────────────────────────┘  │
│              │                                                     │
│              │  NOT CONNECTED                                      │
│              │  ┌───────────────────────────────────────────────┐  │
│  Sign out    │  │ [tv]     Living room TV            Internet   │  │
│              │  │          (–) Not connected         [  (●) On ] │  │
└──────────────┴──┴───────────────────────────────────────────────┴──┘
```

Element by element:

- **Summary, 24px.** The answer to "Is everything OK?" It changes with the situation (all copy in section 7).
- **Three filters with counts.** Same three the user already knows, in plain words.
- **Search by name.** It still matches IP and Device ID silently, for people who paste one in.
- **Grouped list, in this order:** Needs attention, Using WiFi now, Stopped, Not connected. A group with nothing in it is not drawn. Grouping does the work that color alone would otherwise do.
- **Row:** device-type icon, name, status with icon and word, then the switch. Nothing else. No address, no band, no speed.
- **The switch** is labelled **Internet** and shows **On** or **Off** inside its own width. On is green with the knob right. Off is red with the knob left.
- **Clicking the switch** opens the confirmation. **Clicking anywhere else on the row** opens Device details.
- **This computer** has no switch, only the words "Always on". A disabled switch invites clicking and confusion.
- **Refresh** is secondary. The list also refreshes by itself every 30 seconds.

**A device that is only half stopped.** It moves to a "Needs attention" group at the top:

```
│ [phone]  Jun's phone                                        │
│          (!) This phone can still use the internet.         │
│              Tap Fix it to stop it fully.        [ Fix it ] │
```

There is no count and no mention of addresses or connections. The user's intent is already known (they stopped it), so the only useful thing to show is the problem and the button that solves it. **Fix it** blocks every remaining Device ID for that device.

### 4.3 Device details

A 400px panel that slides in from the right. The list stays visible, so the user does not lose their place.

```
┌──────────────────────────────┐
│ Close                        │
│                              │
│ [phone]                      │
│ Jun's phone         Rename   │
│ (check) Using WiFi now       │
│                              │
│ ──────────────────────────── │
│ Internet           [ (●) On ]│
│ This phone can use the       │
│ internet on your WiFi.       │
│ ──────────────────────────── │
│ Signal   [bars] Strong       │
│ ──────────────────────────── │
│ More details              ▸  │
└──────────────────────────────┘
```

More details, when opened:

```
│ More details              ▾  │
│ Original name  realme-C21-Y  │
│ Type           Phone  Change │
│ Network number 192.168.1.23  │
│ Device ID      a4:3b:…  Copy │
│ WiFi type      Faster speed  │
│ Connection     Fast          │
```

- The sentence under the switch always describes the current result. It removes the question "does On mean blocking is on?"
- **Type** is guessed from the name and can be changed, because guesses will be wrong. **Needs building.**
- **Connection: Fast / Okay / Slow** is the speed between the device and the router. It is not the speed of the internet plan, and Help says so.
- If one device has several Device IDs, they are listed here, one under the other, with no explanation needed on the main screen.

### 4.4 Websites

```
  Stopped websites
  These websites are stopped for EVERY device on your WiFi,
  including yours.

  ┌────────────────────────────────────────────┐ ┌──────────────┐
  │ Type a website, like roblox.com            │ │ Stop website │
  └────────────────────────────────────────────┘ └──────────────┘

  Quick choices
  Social media     Facebook, TikTok, Instagram        [   (●) On ]
  Videos           YouTube, Netflix                   [Off (●)   ]
  Games            Roblox, Mobile Legends             [Off (●)   ]
  Online gambling  Common betting sites               [Off (●)   ]

  Your list
  roblox.com                                              Remove
  tiktok.com                                              Remove

  Some apps and websites can still open. This works best
  for websites opened in a browser.
```

- **"For EVERY device" comes first.** The router's filter is not per device. A mother who stops YouTube for her son would otherwise find her own YouTube dead and not know why.
- **Quick choices** are toggles, consistent with device blocking. Each shows which sites it includes before the user turns it on. **Needs building** (a list of domains per category, sent through the existing add and remove calls).
- **The text box cleans input.** `https://www.Roblox.com/games` becomes `roblox.com`.
- **The honest limit** is stated once, at the bottom. Router website filters often miss HTTPS traffic and mobile apps. Test this on the real router before shipping.

### 4.5 Help

Four large rows, each a question. Opening one shows short steps and, where possible, the button that does the job.

```
  What do you need help with?

  My internet is slow                                      ▸
  Someone I don't know is on my WiFi                       ▸
  I don't know which device is which                       ▸
  I want to restart my router                              ▸

  Your WiFi names
  TETCO_Home        Longer range     On, has a password
  TETCO_Home_5G     Faster speed     On, has a password
```

"My internet is slow" opened:

1. **5 devices are using your WiFi now.** More devices means slower internet for each one. [See devices]
2. **Move closer to the router.** Walls make the signal weaker.
3. **Try your other WiFi name.** "Faster speed" is better near the router. "Longer range" is better far away.
4. **Restart the router.** It takes about 2 minutes. [Restart router]
5. **Still slow?** Call your internet company.

### 4.6 Settings and Advanced settings

```
  Settings

  Language         English                    ▾
  Text size        Normal   Large   Extra large
  Colors           Light    Dark    Same as Windows

  ──────────────────────────────────────────────
  Advanced settings                           ▸
  For when you know a little more, or someone
  is helping you.
```

Advanced settings, opened:

| Setting | What the user reads | Control | Status |
|---|---|---|---|
| Router address | The address this app uses to find your router. | Text box + Test | Small change (`ROUTER_URL` exists, needs to be editable while running) |
| Find router automatically | Let the app look for your router when it opens. | Switch | Needs building |
| Update the list | How often to check for new devices. | Every 15 sec / 30 sec / 1 min / Only when I click Refresh | Small change |
| Show technical details | Show Network number and Device ID in the device list. | Switch, off by default | Small change |
| Show devices not seen now | Show devices that are not connected. | Switch, on by default | Small change |
| Warn me about new devices | Tell me when a device I have never seen joins my WiFi. | Switch | Needs building |
| Save my device names | Keep a copy of the names you gave, or bring them to another computer. | Save to file / Open a file | Needs building (names already live in `names.json`) |
| Router information | Model and software version. Useful when you call for help. | Show + Copy | Exists |
| Open router page | Open the router's own settings in your browser. For experts. | Button | Exists (must use the saved address) |
| Restart router | Everyone loses internet for about 2 minutes. | Button + confirmation | Exists |
| Turn off all blocking | Give internet back to every stopped device. | Red button + confirmation | Exists |
| Reset this app | Forget names and settings on this computer. Your router does not change. | Red button + confirmation | Needs building |

**What is left out on purpose:** DNS, port forwarding, whitelist mode. A wrong value in any of these can lock the whole family out. Whitelist mode in particular can require a factory reset on this router. "Open router page" covers the expert case.

**WiFi name and password** are in Help, one change at a time (name or password, one WiFi). The password is typed twice and shown before saving, the app warns that every device on that WiFi will disconnect, and if this device drops off it asks the person to join again and then checks the router really changed. If the router page differs in any way from the version the app was made for, nothing is sent.

**Making it flexible for other routers later.** All router-specific code is already in `router.js`. Keep it that way: move it to `routers/tetco-hgu.js` and have each router file export the same functions (`login`, `devices`, `block`, `unblock`, `urlFilter`, `addUrl`, `removeUrl`, `overview`, `reboot`). Supporting PLDT or Converge later then means adding one file and a "Router type" choice in Advanced settings. The UI does not change.

### 4.7 First-time welcome (3 steps)

Shown once, after the first successful sign-in.

```
Step 1 of 3     This is who is using your WiFi.
                Each phone, laptop, or TV shows here.
                                                     [ Next ]

Step 2 of 3     This switch gives or stops the internet.
                [ (●) On ]  can use the internet
                [Off (●)  ]  cannot use the internet
                We always ask you before anything changes.
                                                     [ Next ]

Step 3 of 3     Give your devices names you know.
                realme-C21-Y  →  Mama's phone
                                                     [ Start ]
```

"Skip" is available on every step.

### 4.8 Special states

| State | What is on screen | Button |
|---|---|---|
| Loading, first time | Three gray placeholder rows and "Looking for your devices…" | none |
| Loading, refresh | The list stays as it is. Refresh reads "Checking…" | disabled |
| Empty, no devices | "No devices are using your WiFi now. When a phone or laptop connects, it will show here." | Refresh |
| Empty, search | "No device is named "Lola". Check the spelling." | Clear search |
| Empty, Stopped filter | "Everyone can use the internet now." | Show all devices |
| Empty, Websites | "No websites are stopped." | none (the text box is right there) |
| Computer offline | "This computer is not connected to WiFi. Connect to your home WiFi, then try again." | Try again |
| Router not found | "We can't find your router at 192.168.1.1. 1. Check that the router is on. 2. Check that this computer is on your home WiFi. 3. If your router uses another address, change it." | Try again, Change address |
| Signed out by router | "Please sign in again. The router signed you out to keep it safe." | Sign in |
| Blocking not set up | Full one-time setup screen, below | Open router page, Check again |
| Unexpected error | "Something did not work. Nothing was changed. Try again. If it keeps happening, restart the router." | Try again, Show technical details |

One-time setup screen (shown the first time a switch is used, if the router's filter is off):

```
  One more step before you can stop devices

  Your router has this feature turned off. You only do this once.

  1. Click "Open router page" and sign in.
  2. Click Security, then MAC Filtering.
  3. Choose Enable.
  4. Choose BlackList.
     IMPORTANT: Do not choose WhiteList.
     WhiteList can lock everyone out of your WiFi.
  5. Click Apply Changes.
  6. Come back here and click "Check again".

  [ Open router page ]   [ Check again ]   Not now
```

This is the only screen that uses the router's own English words, because the user has to find those exact words. Add a screenshot of each step when you build it.

---

## 5. Key flows

**Stop a device's internet**
1. User clicks the switch on "Jun's phone".
2. Dialog: "Stop the internet for Jun's phone?" The switch has not moved yet.
3. User clicks **Stop internet**. The button reads "Stopping…" for the few seconds the router needs.
4. Router confirms. Switch moves to Off, red. Card moves to "Stopped".
5. Message: "Jun's phone can't use the internet now. **Undo**" (stays 8 seconds).
6. If the router fails: switch stays On. Message: "We couldn't stop Jun's phone. The router did not answer. Try again."

**Allow a device again**
1. User clicks the switch on a stopped device.
2. Dialog: "Let Jun's phone use the internet again?"
3. User clicks **Allow internet**.
4. Switch moves to On, green. Message: "Jun's phone can use the internet now. **Undo**"

**Rename a device**
1. User opens the device and clicks **Rename**.
2. The name turns into a text box with the text selected, and suggestions below: Mama's phone, Papa's phone, Kuya's laptop, Living room TV.
3. User types or picks one, then presses Enter or clicks **Save name**. Esc cancels.
4. Message: "Saved. This device is now called Mama's phone. **Undo**"

**Stop a website**
1. User opens Websites, types `roblox.com`, clicks **Stop website**.
2. Dialog: "Stop roblox.com for everyone?" with the note that it affects every device.
3. User clicks **Stop for everyone**.
4. The site appears in Your list. Message: "roblox.com is stopped. **Undo**"

**Spot an unknown device**
1. Home summary reads "7 devices are using your WiFi. 1 device has no name yet."
2. The device shows as **Unknown device** with a **Who is this?** button.
3. User clicks it. Panel: "Do you know this device? Turn off the WiFi on your own phone. If this device changes to Not connected, it is your phone."
4. Three choices: **I know it, give it a name** / **I don't know it, stop its internet** / **Decide later**.

**Fix a half-stopped device**
1. The device shows at the top under Needs attention: "This phone can still use the internet."
2. User clicks **Fix it**. No dialog, because the user already chose to stop this device.
3. Button reads "Fixing…". When done, the card moves to Stopped.
4. Message: "Done. Jun's phone can't use the internet now. **Undo**"

---

## 6. Visual design system

### 6.1 Color

Contrast ratios below were calculated with the WCAG 2.1 formula. All text pairs pass AAA (7:1) except where noted.

**Light (default)**

| Token | Hex | Used for | Contrast |
|---|---|---|---|
| `bg` | `#F4F5F2` | Window background | |
| `surface` | `#FFFFFF` | Cards, dialogs, panels | |
| `text` | `#1A1D1B` | All main text | 17.0 on surface, 15.5 on bg |
| `text-2` | `#3F4541` | Helper text | 9.8 on surface, 9.0 on bg |
| `primary` | `#14508C` | Main buttons, links, focus ring | 8.2 with white |
| `ok` / `ok-bg` | `#17542B` / `#E4F1E6` | Can use the internet | 7.7 |
| `stop` / `stop-bg` | `#8E1919` / `#FBE7E5` | Internet is stopped | 7.7 |
| `warn` / `warn-bg` | `#5E3F00` / `#FCEFCC` | Needs your attention | 8.4 |
| `idle` / `idle-bg` | `#3F4541` / `#E9ECE7` | Not connected | 8.2 |
| `danger` | `#A32020` | Red buttons, switch Off | 7.5 with white |
| `switch-on` | `#1E6B37` | Switch On track | 6.5 with white (AA; it is a control) |
| `border-input` | `#6F7671` | Text box outlines | 4.7 (needs 3.0) |
| `border` | `#DADED7` | Dividers only, never the only cue | |

**Dark**

| Token | Hex | Contrast |
|---|---|---|
| `bg` | `#1C1F1D` | |
| `surface` | `#272B28` | |
| `text` | `#F3F5F2` | 13.1 on surface, 15.2 on bg |
| `text-2` | `#D3D9D3` | 10.0 on surface, 11.6 on bg |
| `primary` with `#0C2238` text | `#9CC7F2` | 9.1; 8.1 as a link on surface |
| `ok` / `ok-bg` | `#B7E4C1` / `#1F3A27` | 8.8 |
| `stop` / `stop-bg` | `#FFC2BD` / `#4A2220` | 8.9 |
| `warn` / `warn-bg` | `#F5D78C` / `#3F3310` | 8.9 |
| `idle` / `idle-bg` | `#D3D9D3` / `#343935` | 8.2 |
| `danger` with `#3B0907` text | `#FF9C94` | 8.5 |
| `switch-on` | `#6FC285` | 6.7 on surface |
| `border-input` | `#8D968E` | 4.7 on surface |

What the colors mean, and they mean nothing else: **green** = can use the internet, **red** = stopped, **amber** = you should look at this, **gray** = not here now, **blue** = you can click this. Blue is the action color so that green and red stay free for status.

### 6.2 Type

**Noto Sans**, bundled with the app so it works with no internet. It is free and reads well in Filipino languages, including ñ.

| Style | Size / line | Weight | Used for |
|---|---|---|---|
| Summary | 24 / 32 | 600 | Home summary sentence |
| Screen title | 22 / 30 | 600 | Websites, Help, Settings, dialog titles |
| Name | 18 / 26 | 600 | Device names |
| Body | 16 / 24 | 400 | Everything else |
| Button | 16 / 24 | 600 | Buttons, tabs |
| Small | 16 / 22 | 400, `text-2` | Status and helper text. Smaller role, same size. |
| Group label | 14 / 20 | 600 | Section headers only. Never for anything the user must read to finish a task. |

Text size setting scales all of it: Normal 100%, Large 115%, Extra large 130%.

### 6.3 Space and shape

- Spacing: 8, 16, 24, 32, 48. 4 is allowed only between an icon and its label.
- Radius: 8px for buttons and text boxes, 12px for cards and dialogs, full for switches and badges.
- Borders: 1px. Text boxes use `border-input`. Cards use `border`.
- Shadow: cards have none. Dialogs, the side panel, and toasts use `0 8px 24px rgb(0 0 0 / 0.12)`. A shadow means "this is on top of the page".
- Minimum target: 44x44px, including the switch.

### 6.4 Icons

[Lucide](https://lucide.dev), 24px, 2px stroke, inlined as SVG. Every icon sits next to a word.

| Meaning | Icon |
|---|---|
| Phone, laptop, TV, tablet, unknown | `smartphone`, `laptop`, `tv`, `tablet`, `circle-help` |
| Using WiFi now | `circle-check` |
| Internet stopped | `ban` |
| Not connected | `circle-minus` |
| Needs attention | `triangle-alert` |
| Signal | `signal`, `signal-medium`, `signal-low` |

### 6.5 Components

- **Button, primary.** Blue fill, 44px tall. One per screen or dialog.
- **Button, secondary.** White, `border-input` outline, dark text.
- **Button, danger.** Red fill. Only inside a confirmation dialog or Advanced settings.
- **Toggle.** 88x44px hit area, 80x36px track, 28px knob, the word On or Off in the empty half. While saving, the knob shows a spinner and the toggle ignores clicks. It moves only after the router confirms, so it never lies.
- **Device card.** 72px tall row: 40px icon tile, name, status line, toggle on the right.
- **Status badge.** Icon + word on its `-bg` color. 28px tall.
- **Confirmation dialog.** 440px wide. Title is a question with the device name. One or two sentences of what will happen. Buttons name the action ("Stop internet"), never "OK". Focus starts on **Cancel**.
- **Toast.** Bottom center, one line plus **Undo**, 8 seconds, pauses on hover or focus. Error toasts stay until closed.
- **Search.** Full width, 44px, clear button appears once there is text.
- **Filter tabs.** Three segments with counts, 44px tall. Selected = filled `text` with white label.
- **Empty state.** One sentence, one optional button, left aligned where the list would be. No illustration.

---

## 7. Microcopy

The complete text. `{name}` is the device name, `{site}` the website, `{n}` a number.

**Word choice:** "Stop internet" over "Block internet". "Stop" is learned earlier and is used in daily Filipino English. "Block" can sound like a punishment or a permanent action. This is an assumption, and task 2 in the test plan checks it.

### Labels and navigation

Devices · Websites · Help · Settings · Sign out · Refresh · Search by name · All · Using WiFi now · Stopped · Not connected · Needs attention · Internet · On · Off · Always on · More details · Close · Rename · Save name · Cancel · Undo · Try again · Fix it · Who is this? · Unknown device · This computer · Original name · Type · Network number · Device ID · Copy · Signal · Strong · Okay · Weak · WiFi type · Faster speed · Longer range · Connection · Fast · Slow · Language · Text size · Colors · Advanced settings · Router address · Change · Test · Save · Find it for me

### Home summary

| Situation | Text |
|---|---|
| All good | 5 devices are using your WiFi. Everything looks normal. |
| One device | 1 device is using your WiFi. Everything looks normal. |
| Nobody | No devices are using your WiFi now. |
| Unknown device | 7 devices are using your WiFi. 1 device has no name yet. |
| Half stopped | Jun's phone can still use the internet. Please check it. |
| Blocking not set up | 5 devices are using your WiFi. You can't stop devices yet. [Set it up] |
| Can't reach router | We can't check your WiFi right now. |

### Dialogs

| Action | Title | Body | Buttons |
|---|---|---|---|
| Stop device | Stop the internet for {name}? | {name} won't be able to open websites or apps on your WiFi. You can turn it back on any time. | Cancel / **Stop internet** |
| Allow device | Let {name} use the internet again? | {name} will be able to open websites and apps on your WiFi. | Cancel / **Allow internet** |
| Stop website | Stop {site} for everyone? | No device on your WiFi will be able to open {site}. That includes your own devices. | Cancel / **Stop for everyone** |
| Allow website | Allow {site} again? | Every device on your WiFi will be able to open {site}. | Cancel / **Allow website** |
| Stop a category | Stop all {category} for everyone? | This stops {list}. It affects every device, including yours. | Cancel / **Stop for everyone** |
| Restart router | Restart your router? | Everyone will lose the internet for about 2 minutes. It will come back by itself. | Cancel / **Restart router** |
| Turn off all blocking | Give internet back to everyone? | {n} stopped devices will be able to use the internet again. | Cancel / **Allow all devices** |
| Reset app | Reset this app? | The app will forget your device names and settings. Your router will not change. | Cancel / **Reset app** |
| Sign out | Sign out? | You will need your router password to come back in. | Cancel / **Sign out** |

### Success messages

- {name} can't use the internet now. Undo
- {name} can use the internet now. Undo
- Saved. This device is now called {name}. Undo
- {site} is stopped. Undo
- {site} is allowed again. Undo
- Your router is restarting. Wait about 2 minutes.
- Router address saved.
- Copied.

### Loading

Signing in… · Looking for your devices… · Checking… · Stopping… · Allowing… · Fixing… · Saving… · Looking for your router…

### Errors

| Case | What happened | Why | What to do |
|---|---|---|---|
| Wrong password | We couldn't sign you in. | The user name or password is not right. | Check the sticker under your router and try again. |
| Someone else signed in | We couldn't sign you in. | Someone may already be signed in to the router. | Close the router page in your browser, wait 1 minute, and try again. |
| Empty fields | Please type your user name and password. | Both are needed. | Type both, then click Sign in. |
| Router not found | We can't find your router. | It may be off, or it uses another address. | Check that it is on. Or click Change address. |
| Bad address typed | That doesn't look like a router address. | A router address is 4 numbers with dots. | Type it like this: 192.168.1.1 |
| Public address typed | We can't use that address. | It is not inside your home network. Your password could go to a stranger. | Use an address that starts with 192.168, 10, or 172. |
| Other router model | This router is not supported yet. | This app was made for TETCO WiFi. Your router works in a different way. | Use your router's own page to make changes. [Open router page] |
| Router slow (timeout) | Your router is taking too long. | It may be busy. | Wait a few seconds and try again. |
| Stop failed | We couldn't stop {name}. | The router did not save the change. | Try again. If it fails twice, restart the router. |
| Allow failed | We couldn't allow {name}. | The router did not save the change. | Try again. If it fails twice, restart the router. |
| Blocking is off | You can't stop devices yet. | This feature is turned off in your router. | Click Set it up. It takes about 2 minutes. |
| WhiteList mode | Please don't stop devices yet. | Your router is set to WhiteList. This mode can lock everyone out. | Open the router page and change it to BlackList. |
| Try to stop own computer | You can't stop this computer. | You would lose the connection to your router. | Choose a different device. |
| Website not valid | That doesn't look like a website. | A website name has a dot in it. | Type it like this: roblox.com |
| Website list full | We couldn't add {site}. | Your router's list may be full. | Remove a website you don't need, then try again. |
| Name not saved | We couldn't save the name. | This computer did not let the app save it. | Try again. |
| Signed out | Please sign in again. | The router signed you out to keep it safe. | Type your password. |
| Computer offline | This computer is not connected. | WiFi may be off on this computer. | Connect to your home WiFi, then try again. |
| Anything else | Something did not work. | We're not sure why. | Try again. If you ask someone for help, show them Technical details. |

Raw messages like `Could not find csrftoken on router page` only ever appear inside **Technical details**, closed by default.

### Other screen text

- Sign in: **Sign in to your router.** Use the name and password for your router. It is often on a sticker under the router.
- Sign in footer: Made for TETCO WiFi. Other internet companies have not been tested. Your password is not saved on this computer.
- Websites header: These websites are stopped for every device on your WiFi, including yours.
- Websites footer: Some apps and websites can still open. This works best for websites opened in a browser.
- Device panel, On: This {type} can use the internet on your WiFi.
- Device panel, Off: This {type} can't use the internet on your WiFi.
- Private address note, in Help: Some phones change their ID by themselves. If a phone you stopped comes back as a new device, stop it again.

---

## 8. Accessibility

**Keyboard**
- Tab order: sidebar, summary actions, filters, search, device rows. Within a row: open details, then the switch.
- `Space` flips a switch (opens the confirmation). `Enter` opens a row. `Esc` closes a dialog or panel. `F5` refreshes. `Ctrl+F` goes to search.
- Dialogs trap focus and return it to the control that opened them.

**Screen reader**
- Switch: `<button role="switch" aria-checked="true" aria-label="Internet for Jun's phone">`.
- Summary and toasts: `role="status"`. Error toasts: `role="alert"`.
- Filter tabs announce their count: "Stopped, 1 device".
- Decorative icons get `aria-hidden="true"`, because the word next to them already says it.

**Focus:** 3px `primary` ring, 2px offset, on everything focusable. Never removed.

**Windows zoom**
- All sizes in `rem`. At 125% the layout is unchanged. At 150% on a 1024px-wide screen (about 683 CSS px) the sidebar becomes a top row and the details panel becomes full width.
- Names wrap to two lines. They are not cut off.

**Motion:** transitions of 150ms or less. Nothing flashes or blinks. `prefers-reduced-motion` turns transitions off.

**Color:** every state has an icon and a word. The switch also has knob position and the word On or Off. The app is fully usable in grayscale.

---

## 9. Developer handoff

### Layout

| Window width (CSS px) | Sidebar | Content | Device details |
|---|---|---|---|
| under 800 | Top row, 56px | Full width, 16px padding | Full-screen sheet |
| 800 to 1279 | 208px | Fluid, 24px padding | 400px overlay |
| 1280 and up | 240px | Max 880px, 32px padding | 400px, docked |

Default window 1160x780. Set Electron `minWidth: 800`, `minHeight: 600`, so 1024x640 fits with room for the taskbar.

### States

| Component | Default | Hover | Pressed | Disabled | Loading |
|---|---|---|---|---|---|
| Primary button | `primary` fill | 8% darker | 16% darker | `idle-bg` fill, `idle` text | Spinner + verb ("Saving…"), same width |
| Secondary button | Outline | `bg` fill | `idle-bg` fill | `border` outline, `idle` text | Spinner + verb |
| Danger button | `danger` fill | 8% darker | 16% darker | `idle-bg` fill | Spinner + verb |
| Toggle | On green / Off red | Knob grows 2px | Knob stretches 4px | Not used. Show text instead. | Spinner in knob |
| Device row | `surface` | `bg` | `idle-bg` | n/a | Placeholder bar |
| Text box | `border-input` | `text-2` outline | n/a | `idle-bg` fill | Spinner at right |

### Structure

```html
<div class="app">
  <nav class="sidebar" aria-label="Sections">
    <a aria-current="page">Devices</a>
    <a>Websites</a>
    <a>Help</a>
    <a>Settings</a>
    <button class="sign-out">Sign out</button>
  </nav>

  <main class="view" data-view="devices">
    <header class="summary" role="status">…</header>
    <div class="filters" role="tablist">…</div>
    <label class="search">…</label>

    <section class="device-group" data-group="online">
      <h2>Using WiFi now</h2>
      <ul>
        <li class="device-card" data-state="online">
          <button class="device-open">
            <span class="device-icon" aria-hidden="true"></span>
            <span class="device-name">Mama's phone</span>
            <span class="status status--ok">Using WiFi now</span>
          </button>
          <button class="toggle" role="switch" aria-checked="true"
                  aria-label="Internet for Mama's phone">On</button>
        </li>
      </ul>
    </section>
  </main>

  <aside class="details" hidden>…</aside>
  <dialog class="confirm">…</dialog>
  <div class="toast" role="status" aria-live="polite"></div>
</div>
```

```css
.app { display: grid; grid-template-columns: 13rem 1fr; height: 100vh; }
.device-card {
  display: grid; grid-template-columns: 1fr auto;
  align-items: center; gap: 1rem;
  min-height: 4.5rem; padding: 0.5rem 1rem;
  background: var(--surface);
}
.device-card + .device-card { border-top: 1px solid var(--border); }
```

Use native `<dialog>` with `showModal()` in place of `confirm()` and `prompt()`. It gives focus trapping and Esc for free.

### Build order

1. Design tokens, sidebar, device list with toggles, confirmation dialog, toast with Undo.
2. Sign-in with editable router address. `BASE` in `router.js` is a `const` read once at startup, so it needs a setter. Clear stored credentials when the address changes. The "Open portal" link in `index.html` is hard-coded to `192.168.1.1` and must use the saved address.
3. Error mapping: give each error in `router.js` a `code`, and translate codes to the copy in section 7 in the UI.
4. Websites, Help, Settings, Advanced settings.
5. The items marked **Needs building**.

### Two bugs in the current code to fix during the build

- **Two different people's phones can be merged into one device.** `buildGroups()` groups entries by hostname. If two children both have a phone called `iPhone`, they become one row, and stopping one stops both. Group automatically only when it is safe, and treat common names (`iPhone`, `iPad`, `Galaxy…`, `android-…`) as separate devices. This matters more once the UI hides that grouping is happening.
- **A device can show as Blocked while it has internet.** `buildGroups()` counts `inFilterList` as blocked, but a rule does nothing while the router's filter is off or in WhiteList mode. The switch must read `blocked`, and the "not set up" state must cover the rest.

---

## 10. Usability test plan

Five people who do not work with computers for a living. Include at least two who prefer Bisaya or Tagalog, one over 55, and use a low-end laptop. Read each task aloud in their language. Do not help.

| # | Task | Pass | Target |
|---|---|---|---|
| 1 | "Tell me how many devices are using this WiFi right now." | Says the correct number | 5 of 5, under 5 seconds |
| 2 | "Your son's phone is called Jun's phone. Make it so he can't use the internet." Then: "What did you just do?" | Switch is Off, and they can explain it in their own words. Run once with "Stop internet" and once with "Block internet". | 5 of 5, under 30 seconds |
| 3 | "He finished his homework. Give him the internet back." | Switch is On, no help | 5 of 5, under 15 seconds |
| 4 | "Stop Roblox." Then: "Can you still open Roblox on your phone?" | Site is added, and they answer "no" (they understood it is for everyone) | 4 of 5 |
| 5 | "There is a phone here you don't know. What would you do?" | Finds Unknown device, opens Who is this?, and picks a sensible choice | 4 of 5, under 60 seconds |

After each session ask one question: "Were you ever afraid you would break something?" Any "yes" is a design bug. Write down where.

---

## Self-review as a first-time user who reads little English

Things that would have confused me in the first draft, and what changed:

- "Internet: Off" could mean the whole house has no internet. **Fix:** the switch always sits on a row with a device name, and the dialog repeats the name.
- "On" could mean "blocking is on". **Fix:** green, plus the sentence "This phone can use the internet" in the panel, plus welcome step 2 shows both positions.
- "Stopped" alone could mean the phone is broken. **Fix:** the status line says "Internet stopped".
- "Fast" could be read as my internet plan is fast. **Fix:** it moved into More details.

## Assumptions

1. The person using the app is the owner or is allowed to manage the router.
2. Only the TETCO router (HGU, firmware V2.3) is tested. Another router at another address may not work at all.
3. A device that is not on the WiFi list is shown as "Not connected". The router does not clearly report wired devices, so a TV on a cable may show as Not connected.
4. There is no schedule ("stop at 10 PM every night") because the current code has none. It is a good next feature.
5. There is no per-device website blocking because this router's URL filter applies to everyone.
6. The app cannot measure how much internet each device uses, so it never names a device as the cause of slow internet.
7. Copy is written in English first. Bisaya and Tagalog need a native speaker to translate and test it, not machine translation.
