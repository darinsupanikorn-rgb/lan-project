import * as React from "react/jsx-dev-runtime";
import { translateProps } from "./core";
import { currentTranslator } from "./current";

export type { JSX } from "react/jsx-dev-runtime";
export const Fragment = React.Fragment;

type JsxDev = (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => unknown;
const make = (React as unknown as { jsxDEV: JsxDev }).jsxDEV;

export const jsxDEV: JsxDev = (type, props, ...rest) => {
  const t = currentTranslator();
  return make(type, t ? translateProps(type, props, t) : props, ...rest);
};
