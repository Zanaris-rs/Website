"use client";

import type { ViewCtx } from "./NativeView";
import v from "./Views.module.css";

/** Placeholder: filled in on its own branch. */
export default function CluesView({ ctx }: { ctx: ViewCtx }) {
  return <div className={v.state}>Coming soon: {ctx.address}</div>;
}
