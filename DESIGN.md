---
name: WrenchRookie
description: Your car, explained in plain English. A daylight garage app with a night-time instrument cluster.
colors:
  accent-orange: "#e8620c"
  accent-ink: "#ffffff"
  brand-orange: "#f26a12"
  logo-navy: "#1b2636"
  navy-raised: "#24344a"
  navy-line: "#33435a"
  cluster-night: "#111a27"
  cluster-panel: "#1a2638"
  cluster-line: "#2b3a50"
  cluster-text: "#eef2f6"
  cluster-text-dim: "#a9b7c6"
  cluster-link: "#a9c1e2"
  steel: "#6f8fb8"
  steel-ink: "#3d5f8f"
  tassel-gold: "#ffc145"
  grouped-grey: "#f2f2f7"
  card-white: "#ffffff"
  fill-grey: "#e9ecf1"
  hairline: "#e3e3e8"
  ink: "#000000"
  ink-dim: "#6e6e73"
  ink-faint: "#8a8a8e"
  ok: "#248a3d"
  warn: "#b25f00"
  bad: "#d70015"
  info: "#0063cc"
  dot-ok: "#34c759"
  dot-warn: "#ffcc00"
  dot-bad: "#ff3b30"
  dot-info: "#007aff"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, 'Segoe UI', Roboto, sans-serif"
    fontSize: "56px"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  reading:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  reading-night:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif"
    fontSize: "clamp(44px, 5.2vw, 76px)"
    fontWeight: 300
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  code:
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "15px"
    fontWeight: 700
    fontFeature: "tnum"
rounded:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "14px"
  card: "18px"
  plan: "22px"
  sheet: "26px"
  pill: "99px"
  cluster: "300px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "22px"
  xl: "28px"
  section-night: "110px"
components:
  button-primary:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-primary-large:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.lg}"
    padding: "0 22px"
    height: "52px"
  button-secondary:
    backgroundColor: "{colors.fill-grey}"
    textColor: "{colors.steel-ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.steel-ink}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  input:
    backgroundColor: "{colors.fill-grey}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.card}"
    padding: "16px 18px"
  group-row:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    padding: "10px 16px"
    height: "48px"
  status-pill:
    backgroundColor: "{colors.fill-grey}"
    textColor: "{colors.ink-dim}"
    rounded: "{rounded.pill}"
    padding: "0 9px"
    height: "24px"
  plan-badge:
    backgroundColor: "{colors.tassel-gold}"
    textColor: "{colors.logo-navy}"
    rounded: "{rounded.xs}"
    padding: "3px 7px"
  ruler-mark:
    backgroundColor: "{colors.steel}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.pill}"
    size: "22px"
  ruler-mark-soon:
    backgroundColor: "{colors.accent-orange}"
    textColor: "{colors.card-white}"
  ruler-mark-overdue:
    backgroundColor: "{colors.dot-bad}"
    textColor: "{colors.card-white}"
---

# Design System: WrenchRookie

## Overview

**Creative North Star: "The Daylight Garage, the Night Cluster"**

WrenchRookie lives in two lights. At home it is a daylight garage: an Apple-clean grouped-grey ground, white rounded groups with hairline rows, a big illustrated car on a soft spotlight, and status as small coloured dots beside plain words. In the car (the Drive screen's dial panel), and on the signed-out pages that sell the car's own voice, it turns to the logo's navy and becomes an instrument cluster: light numerals, steel and gold sweep dials, lamps that glow. Both lights share one type family, one orange action and the logo's steel blue, so a driver moving from the driveway to the driver's seat never meets a different product.

Density is calm and glanceable: large numerals, 44 px and taller targets, one main action per screen. Depth comes from tone (grey ground, white groups, navy panels), not from shadows. The orange is rare on purpose; it is the "Rookie" in the wordmark and the one thing a screen wants you to press.

**Key Characteristics:**
- Grouped-grey ground (#f2f2f7) with borderless white groups and 0.5 px hairline rows.
- One orange action per screen; links and secondary buttons in darkened steel.
- Navy surfaces for the Drive screen's dial panel (`.cluster`), the sign-in brand panel, the Pro plan and the landing page.
- Status as small dots or numbered marks, always beside words.
- Inter throughout, tight negative tracking on headings, tabular numerals on every reading.
- Flat by default; shadows only for things floating over the page.

## Colors

The palette is the logo's: navy tile, steel wrench, orange glasses, gold tassel, set on Apple-style system greys.

### Primary
- **Rookie Orange** (accent-orange): the one main action per screen (`.btn.primary`: Continue, Save, Explain it, Start free), the active nav icon, the selected car underline, the caret, the dev strip, and a "due soon" ruler mark. Text on it is white.
- **Wordmark Orange** (brand-orange): only the "Rookie" half of the wordmark, matching the logo file. Not for UI.

### Secondary
- **Logo Navy** (logo-navy): the brand tile. Active tab label, onboarding step bar and selected-field ring, account avatar, the sign-in brand panel, the privacy promise block, the Pro plan card, the ruler's "now" bar.
- **Cluster Night** (cluster-night) with **Cluster Panel** (cluster-panel), **Navy Raised** (navy-raised) and **Cluster Line** (cluster-line): the night palette. The Drive screen stays in the light app; only its three main dials sit on one navy panel (`.cluster`), which redefines the neutral variables locally with a brighter steel (#8fb0dc) for the arcs. The landing page sits on cluster-night; `.drive-mode` (full night palette) is now used only by the /preview design pages. Text on them is cluster-text and cluster-text-dim; links turn cluster-link.
- **Steel** (steel): the logo outline. Data and secondary marks: gauge arcs, the RPM dial, ruler marks, MPG bars, row icons, onboarding goal icons, text selection tint. Never for small text on white.
- **Steel Ink** (steel-ink): steel darkened to read as text. Links, secondary and ghost buttons, focus rings, selected chips and segments, count badges.

### Tertiary
- **Tassel Gold** (tassel-gold): on light app surfaces, plan badges (and a 55% tint for manual-search highlights). On navy surfaces it is the logo's tassel: the coolant dial, the gold emphasis in the landing headline, the "soon" lamp, and icons in the sign-in pitch and privacy promise. Text on gold is navy.

### Neutral
- **Grouped Grey** (grouped-grey): the app ground and the modal body.
- **Card White** (card-white): groups, cards, tiles, sheets.
- **Fill Grey** (fill-grey): input and secondary-button fill, gauge track, segmented control well.
- **Hairline** (hairline): 0.5 px row dividers and 1 px chip and check borders.
- **Ink / Ink Dim / Ink Faint** (ink, ink-dim, ink-faint): primary text, secondary text and labels, tertiary text and inactive tab labels.
- **Status text** (ok, warn, bad, info): legible status words and pill text on white. **Status dots** (dot-ok, dot-warn, dot-bad, dot-info): the brighter system colours, used only as dots, marks and lamps.

### Named Rules
**The One Orange Rule.** Each screen, or each viewport on the long landing page, carries at most one orange button. Everything else is steel-ink secondary or ghost. Modal footers pair a ghost Cancel with one orange confirm.

**The Gold Is Earned Rule.** On light surfaces gold marks a plan and nothing else. On navy it may play the tassel: a dial, a lamp, a word of emphasis, an icon. It is never a button.

**The Dot Plus Word Rule.** A status colour never stands alone: every dot, pill, lamp and ruler mark sits beside its words ("Due soon", "Battery 14.2 V", "in 1,210 mi").

## Typography

**Display Font:** Inter (with -apple-system, SF Pro Text, system-ui fallbacks)
**Body Font:** Inter
**Label/Mono Font:** JetBrains Mono, for trouble codes, VIN-like values and keyboard hints

**Character:** One sturdy grotesque doing everything, tightened as it grows: heavy, close-tracked headlines over calm 16 px body. Readings switch to tabular numerals; in the night cluster they go light (300 to 400), like a real instrument face.

### Hierarchy
- **Display** (800, 56px, 1.05, -0.04em): the showroom car name on Home; the landing headline uses the same weight at clamp(38px, 4.2vw, 60px), the sign-in pitch at 40px. Drops to 34px on phones.
- **Headline** (700, 34px, 1.15, -0.025em): page titles (`h1`), 30px on phones; onboarding 32px.
- **Title** (700, 20px, -0.015em): section and group titles, modal titles. Landing section titles scale to clamp(28px, 3vw, 40px).
- **Body** (400, 16px, 1.45): everything readable. Row subtitles 13px in ink-dim; long landing copy held to 64ch.
- **Label** (500, 13px): field labels, stat labels, ruler end labels. Table headers are the one uppercase use (12px, 600, 0.03em).
- **Reading** (700, 28px, -0.02em, tabular): stat values; gauge values clamp(28px, 5vw, 44px) at 750; tile values 24px.
- **Night Reading** (300, clamp(44px, 5.2vw, 76px), tabular): landing dial numerals. On the Drive dial panel gauge values drop to 400.
- **Code** (JetBrains Mono 700, 15px): trouble-code chips.

### Named Rules
**The Tabular Reading Rule.** Every number a driver compares (miles, RPM, temperatures, prices, ruler marks) uses tabular figures.

**The Night Numeral Rule.** On navy, readings get lighter, not bolder.

## Layout

Desktop is a 232px sticky sidebar beside a content column (max 1120px, 28px padding, 22px gap); Home widens to 1280px and Account narrows to 720px. At 820px and below the sidebar gives way to a blurred bottom tab bar, content padding becomes 18px 16px with room for the bar, and headlines step down. Grids use 16px gaps and collapse 4 to 2 columns at 980px and to one column at 640px.

Rhythm inside groups is 10 to 16px; rows are at least 48px tall; buttons 40px (52px for the main step action). The Home showroom is a two-column stage (car and name left, 360px side column right) with the What's next ruler full width beneath, on a soft white radial spotlight. Onboarding is a single 520px column with a sticky footer action on phones. Sign-in splits a navy brand panel from the form; on phones the panel becomes a header.

The landing page uses fluid side gutters of clamp(16px, 4.4vw, 64px), a 1180px section measure and 110px between sections; the first viewport is a full-width cluster pill (three columns: dial, centre, dial) that stacks to centre over two dials below 980px.

## Elevation & Depth

Flat by default (`--shadow: none`). Depth is tonal: grey ground, white group, fill-grey well; on navy, night ground, panel, raised. Shadows appear only on things that float over the page or are physically lit.

### Shadow Vocabulary
- **Modal lift** (`box-shadow: 0 30px 80px rgba(0, 0, 0, 0.25)`): dialogs over the dimmed backdrop.
- **Drive alert** (`box-shadow: 0 6px 20px rgb(0 0 0 / 0.25)`): warnings pinned above live gauges.
- **Logo tile** (`box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25)`): the brand mark only.
- **Car on navy** (`filter: drop-shadow(0 24px 30px rgba(0, 0, 0, 0.45))`): the illustrated car on the sign-in panel.
- **Lit lamp** (`box-shadow: 0 0 0 2px currentColor, 0 0 24px -2px currentColor`): landing tell-tale lamps, glowing in their own colour on navy.
- **Selected ring** (`box-shadow: inset 0 0 0 2px var(--navy)`): onboarding fields, goals, price options. Rings, not borders, mark selection.

### Named Rules
**The Flat-By-Default Rule.** Cards, groups and tiles never carry a shadow. If something needs to stand out at rest, change its tone.

## Shapes

Generous continuous-feeling corners: 18px on cards, groups and tiles; 12px on buttons, inputs and small panels; 14px on large buttons and onboarding fields; 22px on plan cards; 26px on bottom sheets and the invite card; full pills for status pills, chips, the ruler and step marks. The landing cluster is a 300px-radius stadium (36px when stacked), echoing a dashboard binnacle. Dials are 270-degree arcs with round caps; app gauges are 180-degree arcs. Dividers are 0.5px hairlines; 1px borders only on chips, checks and code chips. Avatars and swatches are circles.

## Components

### Buttons
- **Shape:** gently rounded (12px; 8px small, 14px large).
- **Primary:** Rookie Orange with white text, 40px tall, 16px sides, 600 weight; large variant 52px, 17px text, full width in onboarding, sign-in and sheets.
- **Hover / Focus:** hover brightens primary (brightness 1.06) and dims others (0.97); press nudges down 1px; focus is a 2px steel-ink outline at 2px offset. Disabled at 50% opacity.
- **Secondary:** fill-grey with steel-ink text. **Ghost:** transparent with steel-ink text, fill-grey on hover. **Danger:** text in bad red; a filled red variant exists only for clearing codes.

### Chips
- **Style:** 32px pill, 1px hairline border, ink-dim 13px text.
- **State:** selected chips take a steel-ink border, ink text and a 10% steel-ink tint. On phones chip rows scroll sideways.

### Status pills and dots
- Pills are 24px, 12px/650 text, tinted 13 to 14% of their status colour with a dot. Rows use a bare 10px dot in the system colour beside words.

### Cards / Containers
- **Corner Style:** 18px.
- **Background:** card white on grouped grey; cluster panel in drive mode.
- **Shadow Strategy:** none (see Elevation).
- **Border:** none; inner rows split by 0.5px hairlines.
- **Internal Padding:** 16px 18px; group rows 10px 16px, at least 48px tall, with a trailing value and grey chevron.

### Inputs / Fields
- **Style:** borderless fill-grey, 12px corners, 44px tall, 17px text; large 52px at 22px/650.
- **Focus:** a 2px steel-ink halo at 45% (`box-shadow`), no outline. Onboarding fields are white with a 1.5px hairline ring that turns navy on focus and green when valid.
- **Caret:** orange.

### Navigation
- **Desktop:** off-white sidebar, 550-weight ink-dim links with 12px corners; hover goes white, active gets fill-grey, ink text and an orange icon.
- **Phone:** fixed bottom tab bar, blurred white at 92%, 11px labels; active label navy with an orange icon.
- **Top bar:** sticky, blurred grouped grey, hairline below.

### Gauges and dials
- App gauges: white card, 14px fill-grey arc track, steel fill, red zone tinted at 35% and the fill turning bad red past it. On phones the reading moves under the arc.
- Landing dials: 14px arcs on a cluster-line track, steel for RPM, gold for coolant, light numerals inside, a steel caption in the arc gap. They sweep to full scale and settle over 1.4s (skipped for reduced motion).

### What's next ruler (signature)
The car's upcoming service laid along the miles ahead. A white 18px card titled "What's next" with its source on the right; a 2px track with ticks every 5,000 mi, a navy "now" bar at the left, and numbered 22px steel circles at each job's distance (orange when due soon, red when overdue, overdue jobs pinned at now). The track stops at 30,000 mi. Below, a list repeats each number with the job's full name and "in N mi", so nothing is truncated on the track. The whole card links to Maintenance. It spans full width under the Home showroom.

### Sheets and plans
- Upgrade sheets rise from the bottom on phones (26px top corners, grab handle) and centre as 24px-corner dialogs on desktop. Plan cards are white at 22px; the Pro card is navy with a gold plan badge and a gold inset ring on the landing page.

## Do's and Don'ts

### Do:
- **Do** keep one orange button per screen (or per landing viewport) and make everything else steel-ink secondary or ghost.
- **Do** put content in white 18px groups on the grouped-grey ground, split rows with 0.5px hairlines, and keep rows at least 48px tall.
- **Do** pair every status colour with words, and use the bright system colours only as dots, marks and lamps.
- **Do** use tabular numerals for readings, and light (300 to 400) numerals on navy.
- **Do** put navy on a surface by redefining the neutral variables on that container (`.cluster`, `.drive-mode`), not by restyling components one by one.
- **Don't** turn a whole app screen navy; Michael found the all-navy Drive screen looked like a different app (Dec 2026). Keep screens light and put the blue on one panel.
- **Do** show upcoming service on the What's next ruler: numbered marks on the track, full names in the list below.
- **Do** respect reduced motion: the dial sweep, card entrance and sheet rise all turn off.

### Don't:
- **Don't** use gold as a button or for anything on light surfaces except plan badges and search highlights.
- **Don't** set small text in plain steel (#6f8fb8) on white; use steel ink.
- **Don't** add shadows or borders to resting cards, groups or tiles.
- **Don't** use the wordmark orange outside the wordmark.
- **Don't** add a small uppercase label above headings; the only uppercase in the system is table headers.
- **Don't** truncate a job name on the ruler track; number it and name it in full below.
