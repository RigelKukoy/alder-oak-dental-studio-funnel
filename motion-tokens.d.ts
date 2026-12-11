import "@studio/motion";
declare module "@studio/motion" {
  interface MotionTokens {
    duration: "duration.fast" | "duration.base" | "duration.slow" | "duration.stagger";
    ease: "ease.out" | "ease.in-out" | "ease.soft";
    distance: "space.2xs" | "space.xs" | "space.sm" | "space.md" | "space.lg" | "space.xl" | "space.2xl" | "space.section" | "space.header-gap" | "space.lift" | "space.nudge" | "radius.card" | "radius.media" | "radius.pill" | "grid.gutter" | "grid.margin" | "grid.max-width";
  }
}
