import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/oswald";
import "@fontsource-variable/source-sans-3";
import App from "./App";
import site from "../site.json";
import "./styles.css";

document.title = `${site.brand.name} — ${site.brand.product}`;
document.documentElement.lang = site.language;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
