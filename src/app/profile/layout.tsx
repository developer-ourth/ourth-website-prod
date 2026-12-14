import type { PropsWithChildren } from "react";

import { Metadata } from "next";

export const metadata: Metadata = {
  title: "My profile",
};

export default function Layout({ children }: PropsWithChildren) {
  return children;
}
