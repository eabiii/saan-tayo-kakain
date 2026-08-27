---
name: Saan Tayo Kakain
colors:
  surface: '#fff7ff'
  surface-dim: '#dfd8e0'
  surface-bright: '#fff7ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f9f1fa'
  surface-container: '#f3ebf4'
  surface-container-high: '#eee6ee'
  surface-container-highest: '#e8e0e8'
  on-surface: '#1e1a20'
  on-surface-variant: '#4b4450'
  inverse-surface: '#332f35'
  inverse-on-surface: '#f6eef7'
  outline: '#7c7481'
  outline-variant: '#cdc3d2'
  surface-tint: '#734ba2'
  primary: '#4b2279'
  on-primary: '#ffffff'
  primary-container: '#633b92'
  on-primary-container: '#d6b2ff'
  inverse-primary: '#dab9ff'
  secondary: '#785900'
  on-secondary: '#ffffff'
  secondary-container: '#fdc003'
  on-secondary-container: '#6c5000'
  tertiary: '#483600'
  on-tertiary: '#ffffff'
  tertiary-container: '#644c00'
  on-tertiary-container: '#e0be6c'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#eedbff'
  primary-fixed-dim: '#dab9ff'
  on-primary-fixed: '#2a0053'
  on-primary-fixed-variant: '#5a3289'
  secondary-fixed: '#ffdf9e'
  secondary-fixed-dim: '#fabd00'
  on-secondary-fixed: '#261a00'
  on-secondary-fixed-variant: '#5b4300'
  tertiary-fixed: '#ffdf96'
  tertiary-fixed-dim: '#e5c370'
  on-tertiary-fixed: '#251a00'
  on-tertiary-fixed-variant: '#594400'
  background: '#fff7ff'
  on-background: '#1e1a20'
  surface-variant: '#e8e0e8'
typography:
  headline-xl:
    fontFamily: Lexend
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Lexend
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
  headline-lg-mobile:
    fontFamily: Lexend
    fontSize: 22px
    fontWeight: '600'
    lineHeight: '1.3'
  body-regular:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  body-bold:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '600'
    lineHeight: '1.6'
  label-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: '500'
    lineHeight: '1'
    letterSpacing: 0.01em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  touch-target-min: 48px
  safe-area-bottom: 80px
  gutter: 1rem
  stack-gap: 1.5rem
---

## Brand & Style
The design system embodies the "Decisive Best Friend" personality—warm, playful, and assertive. It uses a **Modern-Tactile** style, blending clean layouts with soft, physical-feeling elements that respond to touch. The UI is optimized for one-handed, mobile-first interaction, ensuring that the critical "deciding" action is always within thumb's reach. 

The aesthetic is inspired by contemporary SaaS simplicity (Shadcn-like) but injected with the vibrant energy of Filipino food culture. It avoids clutter to ensure maximum legibility under the bright sun, catering to users who are out and about looking for their next meal.

## Colors
The palette is built on "Appetizing High-Contrast."
- **Brand Primary (Ube):** A deep, rich purple used for primary actions and brand presence.
- **Brand Secondary (Mango):** A vibrant yellow used for highlights, star ratings, and "Special" tags.
- **Success (Pandan):** A fresh green used for "Open Now" statuses and confirmation states.
- **Neutral High-Contrast:** A near-black for maximum text legibility against the off-white background.
- **Background Light:** A warm, creamy off-white that reduces eye strain compared to pure white while maintaining a clean look.

## Typography
Typography is split between the friendly, rounded **Lexend** for headings and the highly legible, humanist **Be Vietnam Pro** for body and interface text.
- Headlines should use sentence case to maintain a conversational "Taglish" tone.
- Body text prioritizes line height (1.6) to ensure readability while walking.
- "Dito na tayo!" and other decisive calls to action should always use `headline-xl` to emphasize authority.

## Layout & Spacing
The layout follows a **Reachability-Driven** model. 
- **The Thumb Zone:** All primary interactive elements (filters, "Decide" button, navigation) are anchored to the bottom 33% of the screen.
- **Safe Area:** A persistent 80px bottom buffer ensures that PWA browser chrome or home indicators do not obstruct primary actions.
- **Grid:** A simple 4-column fluid grid with 16px (1rem) gutters. 
- **Spacing Rhythm:** Use a strict 8px base scale. Elements are grouped with 24px (stack-gap) to maintain a clean, breathable UI.

## Elevation & Depth
This design system uses **Ambient Shadows** to create a sense of physical layering without appearing heavy.
- **Level 1 (Cards):** A soft, diffused shadow (`0px 4px 12px rgba(0,0,0,0.05)`) differentiates restaurant cards from the background.
- **Level 2 (Floating Action Buttons):** A more defined shadow (`0px 8px 24px rgba(99, 59, 146, 0.2)`) using a tint of the Ube primary color to make the main action feel "lifted."
- **Overlays:** Use a subtle backdrop blur (8px) for modals to keep the context of the restaurant list visible while focusing on the decision.

## Shapes
The shape language is "Extra-Soft" to reinforce the friendly brand personality. 
- **Standard UI (Buttons/Inputs):** 1rem (Large) radius.
- **Containers (Cards/Sheets):** 1.5rem (X-Large) radius.
- Full circles are reserved for profile icons or floating action buttons (FABs).

## Components
- **The "Decider" Button:** A full-width, fixed-bottom button in Ube Purple. It must be at least 56px tall for easy one-handed triggering.
- **Restaurant Cards:** Use a 1.5rem corner radius. Images should have a subtle inner-glow to prevent them from looking "flat." Labels like "Sulit" or "Open Now" appear as Pandan or Mango chips in the top right.
- **Input Fields:** Clean, Shadcn-style borders (1px solid neutral) that thicken to 2px Ube on focus. Labels sit outside the field for accessibility.
- **Decision Overlay:** When the app "decides," a full-screen card pops up using the X-Large radius. It uses the Decisive tone: "Dito na tayo!" in `headline-xl`.
- **Selection Chips:** Used for filters (e.g., "Nearby," "Rice Meal," "Mura"). Use a soft Ube-tinted background when active.
- **List Items:** Minimalist with 16px vertical padding to meet the 48px touch target requirement.