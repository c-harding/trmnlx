// Satori's types take React's ReactNode (`import { ReactNode } from "react"`), but React isn't
// installed: without this, that import doesn't resolve and satori() would accept anything. Our
// elements come from Satori's own JSX runtime (see tsconfig.json's jsxImportSource), so they're
// what it renders.
declare module "react" {
  export type ReactNode = import("satori/jsx").JSXNode;
}
