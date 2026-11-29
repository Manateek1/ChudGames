import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CloudProfile } from "./components/CloudProfile";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CloudProfile />
  </StrictMode>,
);
