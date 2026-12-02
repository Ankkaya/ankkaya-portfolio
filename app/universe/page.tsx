import type { Metadata } from "next";
import Atlas from "./atlas";
import "./universe.css";

export const metadata: Metadata = { title: "太阳系 · ankkaya" };

export default function Universe() {
  return <Atlas />;
}
