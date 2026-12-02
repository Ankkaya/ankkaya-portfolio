import Atlas from "./atlas";
import { preload } from "react-dom";
import "./universe.css";

export default function Universe() {
  preload("/solar/preview/sky.webp", { as: "image", crossOrigin: "anonymous", fetchPriority: "high" });
  return <Atlas />;
}
