# SNOWD design system (native app)

Everything lives in `src/design/`. Import from `~/design`:

```tsx
import { Button, GlassSurface, ListGroup, ListRow, space, typeScale, useTheme } from "~/design";
```

| File | What's in it |
| --- | --- |
| `tokens.ts` | The single source of truth: palette, colour roles (light and dark), type scale, spacing, sizes, radii, elevation, motion, glass settings. |
| `theme.tsx` | `useTheme()` (colour roles for the current scheme), `useMotion()` (motion that respects Reduce Motion), `useReduceTransparency()`, `useBoldText()`. |
| `glass.tsx` | The controls layer: `GlassSurface`, `GlassGroup`, `useGlassMode()`, `useOnGlass()`, `useGlassForeground()`. |
| `primitives.tsx` | `Txt`, `Icon`, `PressableScale`, `Surface`, `Card`, `Button`, `IconButton`, `ListGroup`, `ListRow`, `SectionHeader`, `SheetHeader`, `BottomBar`, `Badge`, `Chip`, `Segmented`, `EmptyState`. |

`src/lib/theme.ts` (`colors`, `type`, `brand`, `ds`, …) is **legacy**. Its colours now come from the tokens, so it stays consistent, but new code should use `~/design`. `components/ui.tsx` (`Button`, `Card`, `Row`, `Group`, `Badge`, `Chip`, `Empty`, `SectionTitle`) and `components/kit.tsx` (`ScalePress`, `Surface`, `BigButton`) keep their old props and draw with the design-system primitives.

## Tokens

### Colour roles

Use roles, never hex values or the raw `palette`. Read them with `const { color } = useTheme()`.

The brand comes from the logo: **SNOWD blue** (the wordmark and app icon; `accent` #2350ff is the shade you tap), **navy ink** (#112b3b) for text, and the **penguin's beak orange** (`highlight` #ff8b45) for unread dots and small highlights. Orange is never used for body text; `highlightText` and `badge` are the readable shades.

| Role | Use | Light | Contrast (light) |
| --- | --- | --- | --- |
| `background` | The page | #f6f8fb | |
| `surface` | Cards, sheets, grouped lists | #ffffff | |
| `surfaceSecondary` | Pressed rows, wells, tracks | #f0f4f8 | |
| `text` | Body and headings | #112b3b | 14.7:1 on surface, 13.8:1 on background |
| `textSecondary` | Supporting text, captions, placeholders, metadata | #526873 | 5.9:1 on surface, 5.3:1 on surfaceSecondary |
| `accent` / `textOnAccent` | The main action button only | #2350ff / #fff | 5.7:1 |
| `accentText` | Links, "Edit", tinted icons | #2350ff | 5.7:1 on surface, 5.1:1 on accentSoft |
| `borderStrong` | Outlines that identify a control (fields, chips, day tiles) | #7e8f99 | 3.35:1 on surface, 3.15:1 on background, 3.03:1 on surfaceSecondary (WCAG 1.4.11) |
| `separator`, `border` | Hairlines and card outlines (decorative) | #e3e9ef, #d8e2e6 | not relied on |
| `success` on `successSoft` | Done, paid | #18765a | 4.9:1 |
| `warning` on `warningSoft` | Needs attention | #9a5100 | 5.4:1 (was #b25e00, 4.3:1) |
| `danger` on `dangerSoft` | Errors, destructive | #b42318 | 5.8:1 (6.6:1 on white) |
| `highlightText` on `highlightSoft` | Orange labels | #b3500e | 4.6:1 |
| `badge` | Unread count badge, white text | #c2410c | 5.2:1 (old #ff6b2c was 2.8:1) |
| `textOnBrandSecondary` | Secondary text on the blue header | #dbe6ff | 7.8:1 on brandMid |
| `chrome` | Solid stand-in for glass | #f8fafd | |
| `scrim` | Behind modals | navy at 45% | |

Ratios were computed with the WCAG 2.x formula for these exact values.

**Grey text.** There is one secondary grey (`textSecondary`, #526873). A separate tertiary grey (#5c6d77) was merged into it: the lightest grey that still reaches 4.5:1 on `surfaceSecondary` (about #5f6f79) is too close to #526873 to read as a different level, so hierarchy comes from size and weight instead. `colors.faint` in the legacy constants now points at `textSecondary`.

**Selection.** Selected chips, tiles, days and options are **pale blue** (`accentSoft`) with an `accent` outline, accent text and a **check**: use `selectedStyle(color)`. A `Segmented` control shows the picked segment as a raised white thumb. **Solid blue (`accent` fill) is only for the main action button.** The selected price pin on the map is navy, as a marker rather than a choice.

**Dark mode.** `darkColors` is fully defined and contrast-checked (e.g. `text` 15.7:1, `textSecondary` 7.6:1 on `surfaceSecondary`, `borderStrong` 3.5:1, `textOnAccent` 5.5:1). It is **switched off** (`DARK_MODE_ENABLED = false` in `theme.tsx`, `userInterfaceStyle: "light"` in app.json) because most screens still read the light-only legacy constants. To turn it on: move the remaining screens to `useTheme()`, then flip both switches and check every screen.

**Theme colours.** The Appearance setting (`lib/appearance.tsx`) still recolours the header band, and work-order step colours (`stepColors` in lib/theme.ts) still tint the header while a job is live. Those are user/brand features and stay outside the role system.

### Typography

Space Grotesk for headings, Instrument Sans for everything else (both loaded in `app/_layout.tsx`); `fontFamily.rounded` (SF Rounded) is there for big numbers on iOS. Sizes follow Apple's Dynamic Type sizes at the default setting:

| Role | Size / line | Face |
| --- | --- | --- |
| `largeTitle` | 34/41 | Space Grotesk Bold |
| `title1` | 28/34 | Space Grotesk Bold |
| `title2` | 22/28 | Space Grotesk Bold |
| `title3` | 20/25 | Space Grotesk SemiBold |
| `headline` | 17/22 | Instrument Sans SemiBold |
| `body` / `bodyStrong` | 17/24 | Instrument Sans Regular / SemiBold |
| `callout` | 16/21 | Instrument Sans Regular |
| `subhead` / `subheadStrong` | 15/20 | Instrument Sans Regular / SemiBold |
| `footnote` | 13/18 | Instrument Sans Regular |
| `caption` | 12/16 | Instrument Sans Medium |
| `overline` | 13/16, uppercase, +0.6 tracking | Instrument Sans SemiBold |
| `metric` / `metricSmall` | 28/34, 22/27, tabular digits | Space Grotesk Bold |
| `button` / `buttonSmall` | 17/22, 15/20 | Instrument Sans SemiBold |

Rules:
- Use `<Txt variant="headline" color="textSecondary">` or spread `typeScale.x` into a style.
- Weight lives in the font family. Don't add `fontWeight` to a brand-font style (it fakes bold or falls back to the system face).
- Text always scales with the system text size. Never fix a text container's height; let rows wrap.
- Only chrome that can't wrap (bars, tab labels, pills on glass) caps growth, with `maxFontSizeMultiplier={textScaleCap.chrome}` (1.4). Buttons use `textScaleCap.display` (1.6).
- `textScaleCap.display` also covers what can't wrap without breaking a word or a number: prices and big metrics, outlined pills and tags, day tiles, all-caps section labels, a card title that shares its row with a badge, and summary cards that open a full page (Orders, Jobs, Home). The page they open grows uncapped, so every word is still reachable at full size.
- Body content is never capped. At `useAccessibilityText()` sizes, side-by-side layouts stack instead: avatar above name, paired tiles one above the other, a badge under its title, a docked price above its button.
- Prices and counts use `metric` (tabular digits).

### Spacing, sizes, shape

- `space`: 0, 2, 4, 8, 12, 16, 20, 24, 32, 40 (`none` … `huge`). Screen gutter is 16 (`size.gutter`).
- `size.tap` = 44: the minimum tap target. Buttons are 44 (`sm`), 50 (`md`) and 56 (`lg`) tall and grow with text.
- `radius`: xs 8, sm 12, md 16, lg 22, xl 28, sheet 34, pill. Add `continuous` (or `borderCurve: "continuous"`) so iOS draws Apple's squircle corners.
- `concentric(outer, inset)`: an inner shape's radius is the outer radius minus the gap, so nested curves stay parallel (a Liquid Glass principle).

### Elevation

`elevation.level0` (flat grouped lists), `level1` (cards), `level2` (content floating over the map, stats), `level3` (overlays). Shadows are for **solid content only**; glass draws its own depth.

### Motion

`motion.duration`: instant 90, fast 150, standard 240, emphasized 360, slow 500 ms. `motion.easing`: standard, decelerate, accelerate (bezier points). `motion.spring`: snappy (presses), gentle (settling), bouncy (celebrations only). `motion.pressScale` 0.97.

Use `useMotion()`:

```tsx
const { reduce, timing, spring } = useMotion();
value.value = spring("snappy") ? withSpring(1, spring("snappy")!) : withTiming(1, timing("fast"));
```

Under **Reduce Motion**, `spring()` returns `null`, `timing()` caps durations at 150 ms, and `reduce` is true: replace scaling, sliding, bouncing and parallax with a cross-fade or nothing. `PressableScale` already dims instead of shrinking. The existing loaders (`PenguinLoader`, `Snowfall`, `Skeleton`) already stop under Reduce Motion.

## Glass: when and how

SNOWD follows Apple's Liquid Glass guidance:

1. **Glass is the controls layer, floating above content**: the tab bar, bars at the top or bottom of a screen, buttons over a map, photo or colour band. **Content is never glass**: cards, list rows, forms, messages, prices.
2. **Never glass on glass.** A `GlassSurface` inside another draws no glass of its own (and warns in development). Put several floating controls in one panel, or in a `GlassGroup` side by side.
3. **Keep text legible.** Use `appearance="dark"` over the blue header or photos (white foreground) and `"light"` over the page or map. Use bold or semibold text on glass. Read the right colour with `useGlassForeground()`; `Chip`, `Segmented` and `IconButton` adapt by themselves via `useOnGlass()`.
4. **One tinted element at most** per group (`tint`), for the primary control. Most glass is untinted.
5. `variant="clear"` only over rich media (the map) and only with bold foreground; default is `"regular"`.

How it is drawn (`useGlassMode()`):

| Mode | When | Drawn with |
| --- | --- | --- |
| `liquid` | iOS 26+ with the glass API present | `expo-glass-effect` `GlassView` / `GlassContainer` |
| `blur` | iOS before 26 | `expo-blur` system chrome material, hairline edge |
| `solid` | Android; **any platform with Reduce Transparency on** | Opaque `chrome` (light) or brand navy (dark), hairline edge, soft shadow |

**Previewing the fallbacks.** In a development build, Settings → Appearance → Developer has **Force blur** (the iOS 18–25 look) and **Force solid** (Android / Reduce Transparency). They call `setGlassOverride()`, are in memory only, and do nothing in release builds. The system tab bar keeps its own look.

The availability check also guards against the iOS 26 betas that lacked the glass API (they crashed). The native tab bar (`NativeTabs`) is drawn by the system: Liquid Glass on iOS 26, `glass.blur.light` before that. Native stack headers on iOS 26 get glass bar buttons from the system.

Where glass is used today:

| Screen | Glass | Solid |
| --- | --- | --- |
| Tab bar | The bar (system) | |
| Home | Notifications bell on the header | Work-order card, shortcuts, summary list |
| Colour header (Jobs, Messages, Profile, work order) | Back button | Search box (you type in it); filter pills (outlined white, solid white + check when on) |
| Jobs, Job board | | Job cards and board cards (solid); outlined tags for areas, size, distance |
| Chat | The composer dock only | Bubbles, day labels, order bar, reply preview, the text field itself |
| Settings | | Plain grouped lists (`ListGroup`/`ListRow`, `ToggleRow`) |
| Find, map view | One panel: title, List/Map, filters; "Swipe up" handle | Shoveler cards, price pins |
| Request service, Post a job | Bottom action dock (`BottomBar`) | The form, price summary |
| Work order | Bottom action dock; labels over the mini map (they wrap, and the map grows with text size) | Status card, receipt, details |

## Primitives

| Component | Use it for | Notes |
| --- | --- | --- |
| `Txt` | Any text | `variant` = type role, `color` = colour role |
| `Icon` | SF Symbols | Defaults to `text` colour |
| `PressableScale` | Custom tappable things | Sinks and springs back; dims under Reduce Motion; haptic |
| `Surface` | Solid content containers | `tone` default / secondary / accent / success / warning / danger; `elevation` |
| `Card` | A tappable Surface | Give it an `accessibilityLabel` |
| `Button` | Actions | `primary` (one per screen), `secondary`, `tinted`, `glass` (floating), `ghost`, `danger`, `dark`; sizes sm/md/lg |
| `IconButton` | Icon-only actions (back, close, bell) | `label` is required; `glass` / `tinted` / `plain`; `dot` for unread |
| `ListGroup` + `ListRow` | Settings-style lists | Tinted icon tile, value, chevron when it opens something, `destructive`, `accent`. At the accessibility sizes the value moves under the title (stacked) |
| `SectionHeader` | Small-capitals heading over a group | Optional action keeps a 44pt target |
| `SheetHeader` | Top of a modal sheet | Grabber, Cancel, centred title, optional trailing action. Plain, since the sheet is already glass on iOS 26 |
| `BottomBar` | A screen's main action pinned to the bottom | Glass dock; pass the safe-area bottom inset and pad the scroll content |
| `Badge` | Status labels | Add `icon` when the colour carries meaning |
| `ChipStrip` | One sideways-scrolling row of chips or day tiles | Bleeds to the screen edge (`inset` = the parent's side padding) so chips run off the edge instead of being cut at the margin |
| `Chip` | Toggle filters and choices | Selected = pale blue, accent outline and a check (`selectedStyle`) + VoiceOver "selected" |
| `Segmented` | 2–4 views of the same thing (List / Map) | Raised white thumb on the selected segment |
| `EmptyState` | Nothing here yet | Icon, title saying what's missing, one line on what to do, one action |

## Accessibility rules

- **Contrast**: text 4.5:1 on its background, control outlines 3:1 (table above). Pick roles, don't invent colours.
- **Colour is never the only cue**: pair status colours with an icon or words (`Badge icon`, `Notice` icons, step labels).
- **Targets**: 44 × 44 pt minimum. Small visuals get `hitSlop` up to 44.
- **Dynamic Type**: everything scales; layouts wrap or stack. Cap only what can't wrap (`textScaleCap`, see Type). Test at the largest accessibility size.
- **Accessibility text sizes** (`useAccessibilityText()`, font scale 1.6 and up, iOS AX1+): side-by-side layouts become one column (ListRow values, job card prices, board card header and buttons), nothing truncates, and views that need room open as a list (Find opens in List for everyone; keep it that way).
- **VoiceOver**: every icon-only control has a label; tappable cards have one label and expose inner actions as `accessibilityActions` (see the Find cards' "Request service"); headers use `accessibilityRole="header"`; selected state uses `accessibilityState`.
- **Reduce Motion**: use `useMotion()`; no scale/slide/bounce/parallax when it's on.
- **Reduce Transparency**: glass becomes solid automatically (`useGlassMode()`); never build translucency that bypasses `GlassSurface`.
- **Bold Text**: `useBoldText()` is available for any custom text that should step up a weight.

## Migrating a screen

1. Replace `colors.x` / `type.x` from `~/lib/theme` with `useTheme().color` and `Txt` / `typeScale`.
2. Replace hand-made cards, rows, chips and buttons with the primitives.
3. Move floating controls onto `GlassSurface` / `IconButton variant="glass"` / `BottomBar`; leave content solid.
4. Check: `npx tsc --noEmit`, `npx expo lint`, then on device with large text, Reduce Motion and Reduce Transparency.

## Remaining steps

Done on `ben/design-glass-2026-12-11`: tokens and primitives; tab bar, Home, Find, request sheet, Post a job, work order, Profile; selection and grey decisions; ListRow stacking; Jobs, Job board; chat composer; Settings lists; the dev glass switch; the wrapping map label; edge-to-edge chip rows.

Still to do, in this order:

1. **Check this round on a simulator** at default size, AX5, Reduce Transparency and with Force blur: Jobs, Job board, Messages, a chat with the keyboard open (the newest message must clear the composer), Settings → Money and Verification, the work-order map label, the request sheet's chip rows.
2. **Profile at AX5** (screenshot 14): the header name and meta still truncate and the "Verify your ID" nudge runs under the tab bar. Let the header wrap, and pad the scroll content by the tab bar.
3. **Login** (`app/login.tsx`): not migrated on purpose while Kacper has uncommitted work there. Migrate once that lands.
4. **Onboarding** (`app/onboarding.tsx`, `components/onboarding/*`): still on the legacy constants. Its chips already use the pale-blue selection; move the rest to `Txt` / `useTheme` and the primitives.
5. **Remaining legacy screens**: Messages rows, Support chat (`settings/support.tsx`: give its composer the same glass dock as chat), Invite (`settings/clients.tsx`), Account, Branding, Property, Payouts (`settings/payments.tsx`, presentation only), Delete account, Service area. Swap `colors.*` / `type.*` for roles and primitives.
6. **Retire the legacy layer**: once nothing imports `colors` / `type` / `font` from `~/lib/theme` or the wrappers in `components/ui.tsx` and `components/kit.tsx`, delete them.
7. **Dark mode** stays **off**. Turn it on only after step 6: flip `DARK_MODE_ENABLED` and `userInterfaceStyle`, then check every screen.
