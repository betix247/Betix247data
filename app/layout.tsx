import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BETIX247",
  description: "Your account dashboard.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
