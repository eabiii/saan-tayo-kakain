# components/ui — shadcn, owned

Added with `npx shadcn@latest add <name>`. `components.json` was written by
hand and `shadcn init` is deliberately never run: init rewrites
`app/globals.css` with its own `--background` / `--foreground` /
`--primary-foreground` vocabulary, which would silently replace the MD3 token
layer that `design/DESIGN.md` is the source of truth for.

**Every component added here must be retokenised before use.** shadcn emits
its own colour names; ours are MD3 roles. The usual substitutions:

| shadcn | ours |
|---|---|
| `bg-background` / `text-foreground` | `bg-surface` / `text-on-surface` |
| `text-primary-foreground` | `text-on-primary` |
| `bg-muted` / `text-muted-foreground` | `bg-surface-container` / `text-on-surface-variant` |
| `border-input` | `border-outline-variant` |
| `ring-ring` | `ring-primary` |
| `rounded-md` (0.375rem) | `rounded-lg` (1rem) for controls, `rounded-xl` for containers |
| default control heights | `min-h-touch-target-min` (48px) |

Take shadcn's behaviour — focus trapping, ARIA wiring, dismissal. Replace its
appearance. See PLAN.md §5 and CLAUDE.md "Interface conventions".
