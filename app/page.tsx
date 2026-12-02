import { preload } from "react-dom";
import Atlas from "./universe/atlas";
import "./universe/universe.css";

export default function Home() {
  preload("/solar/preview/sky.webp", { as: "image", crossOrigin: "anonymous", fetchPriority: "high" });
  return <Atlas />;
}
